const hex = (text: string) =>
  [...text]
    .map((letter) => letter.charCodeAt(0).toString(16).padStart(4, "0"))
    .join("");
const stream = (text: string) =>
  `<< /Length ${text.length} >>\nstream\n${text}\nendstream`;

/** A font whose letters have the numbers of Unicode. It begins at `at`. */
function wideFont(letters: string[], at: number): string[] {
  const names = "/Type /Font /BaseFont /Wide";
  return [
    `<< ${names} /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [${at + 1} 0 R] /ToUnicode ${at + 2} 0 R >>`,
    `<< ${names} /Subtype /CIDFontType2 /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /DW 1000 /CIDToGIDMap /Identity /FontDescriptor ${at + 3} 0 R >>`,
    stream(
      `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /X def /CMapType 2 def 1 begincodespacerange <0000> <ffff> endcodespacerange ${letters.length} beginbfchar\n${letters
        .map((letter) => `<${hex(letter)}> <${hex(letter)}>`)
        .join(
          "\n",
        )}\nendbfchar endcmap CMapName currentdict /CMap defineresource pop end end`,
    ),
    "<< /Type /FontDescriptor /FontName /Wide /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 80 >>",
  ];
}

/** A small PDF for tests, with the lines of each page. */
export function testPdf(pages: readonly (readonly string[])[]): Buffer {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, at) => `${4 + at * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const isWide = (line: string) => /[^\p{ASCII}\u0080-\u00ff]/u.test(line);
  const wide = 4 + pages.length * 2;
  pages.forEach((lines, at) => {
    const text = `BT 72 720 Td ${lines
      .map((line) =>
        isWide(line)
          ? `/F2 12 Tf <${hex(line)}> Tj 0 -20 Td`
          : `/F1 12 Tf (${line.replace(/[()\\]/g, "\\$&")}) Tj 0 -20 Td`,
      )
      .join(" ")} ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + at * 2} 0 R /Resources << /Font << /F1 3 0 R /F2 ${wide} 0 R >> >> >>`,
      stream(text),
    );
  });
  const letters = [...new Set(pages.flat().filter(isWide).join(""))];
  objects.push(...wideFont(letters.length ? letters : [" "], wide));
  let file = "%PDF-1.4\n";
  const places = objects.map((object, at) => {
    const start = file.length;
    file += `${at + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(start).padStart(10, "0")} 00000 n \n`;
  });
  const start = file.length;
  return Buffer.from(
    `${file}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`,
    "latin1",
  );
}
