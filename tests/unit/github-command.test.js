import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { runGhCommand } from "../../lib/github-command.js";

function fakeSpawn(expected) {
  return (command, args, options) => {
    assert.equal(command, "gh");
    assert.deepEqual(args, expected.args);
    assert.equal(options.shell, false);
    assert.equal(options.env.GH_TOKEN, "secret-token-for-test");
    assert.equal(options.env.GH_HOST, "github.com");
    assert.equal(options.env.GH_PROMPT_DISABLED, "1");
    assert.equal(options.env.DATABASE_URL, undefined);
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => true;
    queueMicrotask(() => {
      child.stdout.end(expected.stdout || "");
      child.stderr.end(expected.stderr || "");
      child.emit("close", expected.exitCode ?? 0, null);
    });
    return child;
  };
}

test("runs gh with literal argument array and a restricted environment", async () => {
  const args = ["repo", "list", "--limit", "5"];
  const result = await runGhCommand(args, "secret-token-for-test", {
    spawnImpl: fakeSpawn({ args, stdout: "repo-one\n" }),
    mkdtempImpl: async () => "/tmp/token-proxy-gh-test",
    rmImpl: async () => {},
  });
  assert.deepEqual(result, { exit_code: 0, stdout: "repo-one\n", stderr: "" });
});

test("redacts the token from command output", async () => {
  const args = ["api", "user"];
  const result = await runGhCommand(args, "secret-token-for-test", {
    spawnImpl: fakeSpawn({ args, stdout: "token=secret-token-for-test" }),
    mkdtempImpl: async () => "/tmp/token-proxy-gh-test",
    rmImpl: async () => {},
  });
  assert.equal(result.stdout, "token=[REDACTED]");
});

test("rejects token-printing commands before spawning", async () => {
  await assert.rejects(
    runGhCommand(["auth", "token"], "secret-token-for-test", {
      spawnImpl: () => assert.fail("must not spawn"),
      mkdtempImpl: async () => assert.fail("must not create temp directory"),
    }),
    /does not allow commands that print/
  );
});

test("rejects host and configuration overrides", async () => {
  for (const args of [["repo", "list", "--hostname", "example.com"], ["--config", "hosts.github.com.oauth_token=bad"]]) {
    await assert.rejects(
      runGhCommand(args, "secret-token-for-test", {
        spawnImpl: () => assert.fail("must not spawn"),
        mkdtempImpl: async () => assert.fail("must not create temp directory"),
      }),
      /not allowed/
    );
  }
});

test("rejects malformed arguments", async () => {
  await assert.rejects(runGhCommand(["repo", 4], "secret-token-for-test"), /non-empty string/);
  await assert.rejects(runGhCommand([], "secret-token-for-test"), /between 1 and 100/);
});

test("rejects GitHub CLI extensions before spawning", async () => {
  await assert.rejects(
    runGhCommand(["--repo", "owner/repo", "extension", "install", "owner/name"], "secret-token-for-test", {
      spawnImpl: () => assert.fail("must not spawn"),
      mkdtempImpl: async () => assert.fail("must not create temp directory"),
    }),
    /extensions are not allowed/
  );
});
