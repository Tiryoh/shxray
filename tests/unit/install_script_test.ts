import { assert, assertEquals } from "@std/assert";

import { analyze } from "../../src/analyze/mod.ts";

Deno.test("install.sh parses as POSIX sh and stays clean under shxray", async () => {
  const source = await Deno.readTextFile(
    new URL("../../install.sh", import.meta.url),
  );
  const report = await analyze(source, {
    name: "install.sh",
    variant: "posix",
    locale: "en",
  });

  assertEquals(report.parse.ok, true);
  assertEquals(report.platforms.operatingSystems, ["darwin", "linux"]);
  assertEquals(report.platforms.architectures, ["aarch64", "x86_64"]);
  assertEquals(report.privileges, []);
  assert(
    report.network.integrity.some((fact) =>
      fact.tool === "sha256sum" && fact.verifies
    ),
    "expected sha256sum verification in install.sh",
  );
  assert(
    report.network.integrity.some((fact) =>
      fact.tool === "shasum" && fact.verifies
    ),
    "expected shasum verification in install.sh",
  );
  assert(
    report.sideEffects.every((fact) => fact.kind === "rm-recursive"),
    `unexpected side effects in install.sh: ${
      JSON.stringify(report.sideEffects)
    }`,
  );
});
