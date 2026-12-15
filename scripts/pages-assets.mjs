import { copyFile, mkdir } from 'node:fs/promises'

await mkdir('MyGame/images', { recursive: true })
await mkdir('MyGame/sounds', { recursive: true })
await Promise.all(
  ['preview.png', 'dice-aim.png', 'emote-wheel.png'].map((image) =>
    copyFile(image, 'MyGame/images/' + image),
  ),
)
