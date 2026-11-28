# Desktop Pro Beta 25 — Crop and GPSC/OJAS JPG exports

Apply after the Beta 23 perspective overlay:

`node .release/portal-jpeg-overlay/apply.cjs APP_PATH`

Crop JPG offers **Exact KB** (the default) and **Maximum KB — OJAS/GPSC**.
Exact KB preserves the original contract: 14 KB saves exactly 14 × 1024 bytes.
It selects JPEG quality within the budget, then uses valid COM segments when
needed to match the requested bytes; this changes file length, not clarity.
The save boundary reapplies and verifies the exact target after cleanup.
Maximum mode uses a decimal-KB ceiling, adds no padding, and removes unnecessary
metadata. The KB field label changes with the selected mode. PNG transparency,
WebP exact size, dimensions, Free Transform, Copy and Replace are preserved.
The dedicated Exact KB Image and RRB tools remain outside this change.

GPSC/OJAS shortcuts use native JPEG encoding through a fresh canvas, retain the
existing photo dimensions and date strip, verify the decoded output dimensions,
and fit below both decimal-KB and KiB limits. No input JPEG bytes or metadata are
passed through to output. Original files stay untouched.

The Crop save boundary also validates and strips unnecessary JPEG metadata
before writing, including Copy and Windows lock fallback paths; explicit Exact KB is then padded back to the validated target. Malformed,
progressive, truncated or trailing-data exports fail before file replacement.

Tests use synthetic images rather than customer documents/signatures. They cover
both recruitment shortcuts, byte ceilings, actual decoding, alpha flattening,
metadata/COM removal, malformed output, and real Crop Copy/Replace saves. Browser
checks exercise actual Chromium JPEG exports and the Crop UI. The Windows
candidate workflow installs the resulting app and exercises existing shortcuts
and the crop Worker, then runs both GPSC/OJAS date-picker workflows through the
installed application and checks the resulting JPGs. It does not publish a
release or change the live website.

Validation covers both Exact KB and Maximum KB in the renderer, real Copy/Replace writes and installed Windows Crop saves, plus the GPSC/OJAS shortcuts and existing regression tests.

The reported OJAS `Attack ID 20000008` is a security-rule block, not a diagnosis
of invalid JPEG. Removing metadata alone did not resolve the supplied signature.
These changes improve export compatibility; acceptance on OJAS still needs a
real upload test. If a valid re-encoded JPG still triggers the block, the portal
operator needs the Message ID and request details to locate the matching rule.
