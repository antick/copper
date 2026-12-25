import { expect, it } from "vitest";
import { guessLanguage } from "@/features/editor/guess-language";

it.each([
  [
    "javascript",
    "const total = items.map((item) => item.price);\nconsole.log(total);",
  ],
  ["javascript", 'import a from "./a";\n\na();'],
  [
    "typescript",
    "interface User {\n  name: string;\n}\nexport const greet = (user: User): string => user.name;",
  ],
  [
    "python",
    'def greet(name):\n    if name is None:\n        return "hi"\n    print(name)',
  ],
  ["python", 'import os\nfor name in os.listdir("."):\n    print(name)'],
  ["rust", 'fn main() {\n    let mut x = 5;\n    println!("{}", x);\n}'],
  [
    "go",
    'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("hi")\n}',
  ],
  ["bash", '#!/bin/bash\nfor f in *.txt; do\n  echo "$f"\ndone'],
  ["bash", "cd apps && pnpm install\nsudo apt-get update"],
  ["sql", "SELECT name, count(*) FROM users WHERE age > 3 GROUP BY name;"],
  ["css", ".button {\n  color: red;\n  padding: 4px 8px;\n}"],
  ["html", '<div class="a">\n  <p>Hello</p>\n</div>'],
  ["yaml", "name: test\non:\n  push:\n    branches: [main]"],
  ["json", '{ "a": [1, 2] }'],
  [
    "java",
    'public class Main {\n  public static void main(String[] args) {\n    System.out.println("hi");\n  }\n}',
  ],
  [
    "csharp",
    'using System;\n\nclass A {\n  static void Main() {\n    Console.WriteLine("hi");\n  }\n}',
  ],
  [
    "c",
    '#include <stdio.h>\nint main(void) {\n  printf("hi");\n  return 0;\n}',
  ],
  ["cpp", "#include <iostream>\nint main() {\n  std::cout << 1;\n}"],
  ["ruby", 'class Dog\n  def bark\n    puts "woof"\n  end\nend'],
  ["kotlin", "fun main() {\n    val name = 1\n    println(name)\n}"],
  ["swift", "import SwiftUI\n\nstruct A: View {}"],
  ["php", '<?php\n$name = "a";\necho $name;'],
])("sees %s", (language, code) => expect(guessLanguage(code)).toBe(language));

it.each([
  "apples\npears\nplums",
  "Remember to buy milk and bread.\nThen call Sam about the garden.",
  "Select a day from the list, or order by phone.",
  "Import the photos from the camera: then rest.",
  "2026-01-01 12:00 ERROR failed to open file\n2026-01-01 12:01 INFO retry",
  "src/\n  app/\n  lib/\nREADME.md",
  "+----+\n| ab |\n+----+",
  "Name: Sam\nCity: Pune",
  "x = 1",
  "",
])("does not guess for %j", (text) => expect(guessLanguage(text)).toBeNull());

it("stays quick for long text", () => {
  const start = performance.now();
  for (const line of [
    "a ".repeat(20000),
    "<a ".repeat(9000),
    "{ a: b\n".repeat(5000),
  ])
    guessLanguage(line);
  expect(performance.now() - start).toBeLessThan(500);
});
