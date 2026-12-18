---
name: project_webp_conversion
description: WebP conversion history and current image utility behavior
type: project
---

# WebP Icon Conversion

The April 2026 icon work converted a first batch of weapon artwork to WebP. Check the current asset tree and references before planning further conversion.

[convertToWebp.mjs](../../builds/scripts/convertToWebp.mjs) converts PNG and JPG images using `CWEBP_PATH` and removes original files after successful conversion. It accepts a single file or a directory to recurse through. The `--trim` and `--trim-black` modes use `MAGICK_PATH`, overwrite WebP files, and accept an optional fuzz percentage such as `15%`. In directory mode trimming visits WebP files directly inside the directory. Configure the tool paths in `env/.env` or set `ENV_FILE=local` to use `env/local.env`.

Work from recoverable originals, verify a sample before converting a directory, and update artwork references in content and runtime files. See [build commands](../developer/build-deploy.md#build--deploy).
