heic-to 1.6.7 (Hopper Gee and contributors), LGPL-3.0
Original package: https://registry.npmjs.org/heic-to/-/heic-to-1.6.7.tgz
Source: https://github.com/hoppergee/heic-to/tree/v1.6.7
libheif source: https://github.com/strukturag/libheif
The unmodified upstream dist/next/heic-to.js is gzip-compressed and base64-split
into decoder-1.txt, decoder-2.txt and decoder-3.txt for static hosting.
Reassemble in file order, base64-decode, gzip-decompress to obtain the original
ES module. The app checks its SHA-256 integrity before loading it.
