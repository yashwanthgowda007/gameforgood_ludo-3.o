"""Run a compact, hand-tuned event classifier on an OpenVINO device."""
import json
import os
import sys

import numpy as np
import openvino as ov
import openvino.opset12 as ops

# Features: capture, home-lane progress, endgame pressure, quiet streak.
# Scores: Capture Echo, Crown Lights, Star Parade.
features = ops.parameter([1, 4], np.float32, name="match_features")
weights = ops.constant(np.array([
    [4.0, -0.8, -0.4],
    [-0.2, 2.4, -0.4],
    [0.25, 1.7, -0.2],
    [-0.15, -0.1, 1.4],
], dtype=np.float32))
scores = ops.relu(ops.add(ops.matmul(features, weights, False, False),
                         ops.constant(np.array([0.0, -0.45, 0.65], dtype=np.float32))))
model = ov.Model([scores], [features], "LudoGameMaster")
core = ov.Core()
requested = os.getenv("LUDO_OPENVINO_DEVICE", "AUTO").strip().upper()
available = core.available_devices
preference = ("NPU", "GPU", "CPU") if requested == "AUTO" else tuple(dict.fromkeys((requested, "CPU")))
candidates = [d for kind in preference for d in available
              if d == kind or d.partition(".")[0] == kind]
for device in candidates:
    try:
        compiled = core.compile_model(model, device)
        break
    except RuntimeError as error:
        print(f"OpenVINO {device}: {error}", file=sys.stderr)
else:
    sys.exit("No OpenVINO device compiled the Game Master model.")

print(json.dumps({"device": device, "available": available}), flush=True)
for line in sys.stdin:
    request_id = None
    try:
        data = json.loads(line)
        request_id = data["id"]
        values = np.asarray([data["features"]], dtype=np.float32)
        result = compiled([values])[0][0]
        print(json.dumps({"id": request_id, "event": int(np.argmax(result))}), flush=True)
    except (KeyError, ValueError, TypeError, RuntimeError) as error:
        print(f"Inference failed: {error}", file=sys.stderr)
        print(json.dumps({"id": request_id, "event": None}), flush=True)
