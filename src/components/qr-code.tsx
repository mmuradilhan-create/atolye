import { useMemo } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import createQr from 'qrcode-generator';

/** Kenarda bırakılan boş kare sayısı; daha azında bazı telefonlar okuyamaz. */
const QUIET = 4;

/** Her satırdaki yan yana koyu kareler tek dikdörtgen olur; yüzlerce kare yerine az parça çizilir. */
function darkRuns(text: string) {
  const qr = createQr(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  const runs: { row: number; col: number; length: number }[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (!qr.isDark(row, col)) continue;
      const start = col;
      while (col + 1 < size && qr.isDark(row, col + 1)) col++;
      runs.push({ row, col: start, length: col - start + 1 });
    }
  }
  return { size, runs };
}

export function QrCode({ text, width, label }: { text: string; width: number; label: string }) {
  const { size, runs } = useMemo(() => darkRuns(text), [text]);
  // Kare kenarı tam piksele oturmazsa satır aralarında ince beyaz çizgiler çıkar.
  const px = 1 / PixelRatio.get();
  const cell = Math.max(px, Math.floor(width / (size + 2 * QUIET) / px) * px);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}
      style={{ width: cell * (size + 2 * QUIET), height: cell * (size + 2 * QUIET), backgroundColor: '#FFFFFF' }}>
      {runs.map(({ row, col, length }) => (
        <View key={`${row}-${col}`} style={[styles.dark, {
          top: (row + QUIET) * cell, left: (col + QUIET) * cell, width: length * cell, height: cell,
        }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  dark: { position: 'absolute', backgroundColor: '#000000' },
});
