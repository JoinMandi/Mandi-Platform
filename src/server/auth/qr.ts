import qrcode from "qrcode-generator";

/**
 * Draws a QR code on our server as one SVG path, so the TOTP secret never
 * leaves for a third-party QR service and the QR library never ships to the
 * browser. Error correction M; the type number grows to fit the text.
 */
export function qrSvgPath(text: string): { size: number; path: string } {
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 4;
  const parts: string[] = [];
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) parts.push(`M${col + quiet} ${row + quiet}h1v1h-1z`);
    }
  }
  return { size: count + quiet * 2, path: parts.join("") };
}
