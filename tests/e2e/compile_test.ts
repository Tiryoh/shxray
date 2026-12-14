import { assert, assertEquals } from "@std/assert";

const CLI = new URL("../../src/main.ts", import.meta.url);
const FIXTURE = new URL("../fixtures/installer.sh", import.meta.url);

Deno.test("deno compile embeds sh-syntax and the binary analyzes a script", async () => {
  const directory = await Deno.makeTempDir({ prefix: "shxray-compile-" });
  const binary = `${directory}/shxray`;
  try {
    const compile = await new Deno.Command(Deno.execPath(), {
      args: [
        "compile",
        "--allow-read",
        "--allow-env",
        "--allow-run=/usr/bin/open,/usr/bin/xdg-open,/usr/local/bin/xdg-open,/run/current-system/sw/bin/xdg-open,/usr/bin/wslview,/usr/local/bin/wslview",
        "--output",
        binary,
        CLI.pathname,
      ],
      cwd: new URL("../..", import.meta.url).pathname,
      stdout: "piped",
      stderr: "piped",
    }).output();
    assertEquals(
      compile.code,
      0,
      new TextDecoder().decode(compile.stderr),
    );

    const stat = await Deno.stat(binary);
    assert(
      stat.size > 1_000_000,
      `compiled binary is unexpectedly small: ${stat.size}`,
    );

    const run = await new Deno.Command(binary, {
      args: ["--json", FIXTURE.pathname],
      cwd: "/tmp",
      stdout: "piped",
      stderr: "piped",
    }).output();
    assertEquals(run.code, 0, new TextDecoder().decode(run.stderr));
    assertEquals(new TextDecoder().decode(run.stderr), "");
    const report = JSON.parse(new TextDecoder().decode(run.stdout));
    assertEquals(report.parse.ok, true);
    assertEquals(report.platforms.operatingSystems, [
      "darwin",
      "freebsd",
      "linux",
    ]);
    assertEquals(report.summary.risk, "high");

    const webRun = await new Deno.Command(binary, {
      args: ["--web", "--no-browser", FIXTURE.pathname],
      cwd: "/tmp",
      stdout: "piped",
      stderr: "piped",
    }).output();
    assertEquals(webRun.code, 0, new TextDecoder().decode(webRun.stderr));
    const webUrl = new TextDecoder().decode(webRun.stdout).trim();
    assert(webUrl.startsWith("https://shxray.tiryoh.com/#s="));
    assert(webUrl.includes("name=installer.sh"));
  } finally {
    await Deno.remove(directory, { recursive: true });
  }
});
