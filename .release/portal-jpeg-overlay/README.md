# Desktop Pro Beta 24 — Crop and GPSC/OJAS JPG exports

Apply after the Beta 23 perspective overlay:

`node .release/portal-jpeg-overlay/apply.cjs APP_PATH`

Crop JPG now treats the KB field as a **maximum**. It exports through a fresh
white-backed canvas, selects JPEG quality within the limit, removes ICC/EXIF/XMP
and COM metadata, and validates baseline JPEG markers and the final EOI. It adds
no filler bytes. Width/height, Free Transform, Copy and Replace remain available.
WebP retains its existing exact-size contract. The separate Exact KB Image and
RRB minimum-size tools are outside this change.

GPSC/OJAS shortcuts use native JPEG encoding through a fresh canvas, retain the
existing photo dimensions and date strip, verify the decoded output dimensions,
and fit below both decimal-KB and KiB limits. No input JPEG bytes or metadata are
passed through to output. Original files stay untouched.

The Crop save boundary also validates and strips unnecessary JPEG metadata
before writing, including Copy and Windows lock fallback paths. Malformed,
progressive, truncated or trailing-data exports fail before file replacement.

Tests use synthetic images rather than customer documents/signatures. They cover
both recruitment shortcuts, byte ceilings, actual decoding, alpha flattening,
metadata/COM removal, malformed output, and real Crop Copy/Replace saves. Browser
checks exercise actual Chromium JPEG exports and the Crop UI. The Windows
candidate workflow installs the resulting app and exercises existing shortcuts
and the crop Worker, then runs both GPSC/OJAS date-picker workflows through the
installed application and checks the resulting JPGs. It does not publish a
release or change the live website.

Local validation: all 134 automated tests passed, along with both browser smoke
suites (normal Crop/Free Transform and maximum-size JPG/PNG-alpha exports).

The reported OJAS `Attack ID 20000008` is a security-rule block, not a diagnosis
of invalid JPEG. Removing metadata alone did not resolve the supplied signature.
These changes improve export compatibility; acceptance on OJAS still needs a
real upload test. If a valid re-encoded JPG still triggers the block, the portal
operator needs the Message ID and request details to locate the matching rule.
