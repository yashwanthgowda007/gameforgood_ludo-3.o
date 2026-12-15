# Ludo 3.0 AI Director

This loopback FastAPI service evaluates a board snapshot with an INT4 language model. With both servers running, **Ludo 3.0 AI Director Mode** in Solo and Pass & Play sends snapshots through the game server and applies validated decisions between turns.

## Setup

1. **Install OpenVINO and the service dependencies.** From the project root in PowerShell, with Python 3.12 installed:

   ```powershell
   py -3.12 -m venv .venv-openvino
   .\.venv-openvino\Scripts\python.exe -m pip install -r ai_director\requirements.txt
   ```

2. **Download the quantized model.** This public OpenVINO export includes the model and tokenizer. Keep its files together. [Model card and license](https://huggingface.co/OpenVINO/Qwen2.5-1.5B-Instruct-int4-ov)

   ```powershell
   .\.venv-openvino\Scripts\hf.exe download OpenVINO/Qwen2.5-1.5B-Instruct-int4-ov --revision bc0390db9d2caa08e5ab2ba4010e0bfe2f969686 --local-dir ai_director/models/Qwen2.5-1.5B-Instruct-int4-ov
   ```

3. **Start the local director.** The API is available at `http://127.0.0.1:8000`.

   ```powershell
   .\.venv-openvino\Scripts\python.exe -m uvicorn ai_director.main:app --host 127.0.0.1 --port 8000
   ```

On Linux, use `python3.12 -m venv .venv-openvino`, `.venv-openvino/bin/python` and `.venv-openvino/bin/hf` in the same steps.

## Run alongside the game

Keep the director from step 3 running in one PowerShell terminal. In a second terminal in the project root, run:

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start -- --port 4174
```

Open [Ludo 3.0](http://localhost:4174/) and select **Ludo 3.0 AI Director Mode** in Solo or Pass & Play. The [director health endpoint](http://127.0.0.1:8000/api/health) shows the loaded device. Even when health is ready, the game uses **Local Fallback** for responses that miss its 2.5-second deadline. Stop the director with Ctrl+C in its terminal to test fallback. Keep the game server running.

## Verify the live and offline paths

With Playwright Chromium installed and the game server running, set `LUDO_TEST_URL` to the game URL. Run the following PowerShell commands with the expected director state for each scenario:

```powershell
$env:LUDO_TEST_URL = 'http://localhost:4174'

# With the OpenVINO director running.
$env:LUDO_TEST_LIVE_DIRECTOR = '1'
npx.cmd playwright test test/browser/director.spec.js
Remove-Item Env:LUDO_TEST_LIVE_DIRECTOR

# After stopping the OpenVINO director.
$env:LUDO_TEST_DIRECTOR_OFFLINE = '1'
npx.cmd playwright test test/browser/director.spec.js
Remove-Item Env:LUDO_TEST_DIRECTOR_OFFLINE
```

With neither flag set, the spec uses controlled fast, unavailable, and slow responses to check the telemetry and banner branches independently of hardware speed.

## Device selection

At startup the service queries OpenVINO and tries NPU, Intel integrated GPU, then CPU. If a candidate cannot load the model, it tries the next detected candidate. Set `LUDO_DIRECTOR_DEVICE` to `NPU`, `GPU`, `CPU` or an exact ID such as `GPU.0` to require a specific device. Set `LUDO_DIRECTOR_MODEL` to use a different exported INT4 model directory. On Windows, for example, set `$env:LUDO_DIRECTOR_DEVICE = 'CPU'` before step 3. NPU and GPU support depends on the hardware, driver and model export. [OpenVINO installation troubleshooting](https://docs.openvino.ai/2026/get-started/install-openvino/configurations/troubleshooting-install-config.html)

## REST API

- `GET /api/health` reports readiness, the active device and model name, and all devices reported by OpenVINO. Unavailable models return HTTP 503 with a null device. Startup logs explain the failure.
- `POST /api/director/event` accepts a snapshot. Results use the public event schema in [Swagger UI](http://127.0.0.1:8000/docs). Invalid input returns HTTP 422. The single local pipeline returns HTTP 503 if it is busy or unavailable.

Each `token_positions` entry is the pawn's seat-relative Ludo step. Use `-1` in the yard, `0–50` on the shared track, `51–55` in the home lane and `56` for a finished pawn. `home_count` counts yard pawns. Capture tiles and returned event tiles use global track indices `0–51`. The service constrains decoding to JSON, caps generation at 120 new tokens, and validates targets against the board. Invalid model decisions resolve to `NONE`. The server builds the headline, commentary and factual explanation from the validated decision and supplies the actual device and elapsed inference time.

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health

Invoke-RestMethod http://127.0.0.1:8000/api/director/event -Method Post -ContentType application/json -Body @'
{
  "current_turn": 18,
  "players": [
    {"color": "Red", "token_positions": [20, 56, -1, -1], "home_count": 2, "finished_count": 1},
    {"color": "Green", "token_positions": [3, -1, -1, -1], "home_count": 3, "finished_count": 0}
  ],
  "leader": "Red",
  "trailing_player": "Green",
  "recent_captures": [{"by": "Red", "victim": "Green", "tile_index": 14}]
}
'@
```
