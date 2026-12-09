import test from "node:test";
import assert from "node:assert/strict";
import { buildGitHubSkill } from "../../lib/github-skill.js";

test("GitHub skill binds the selected proxy and MCP endpoint", () => {
  const skill = buildGitHubSkill({
    proxyId: "proxy-123",
    proxyKey: "px_live_test-key",
    serviceUrl: "https://example.test",
  });

  assert.match(skill, /https:\/\/example\.test\/api\/mcp/);
  assert.match(skill, /proxy-123/);
  assert.match(skill, /px_live_test-key/);
  assert.match(skill, /body is an array of literal gh arguments/);
});

test("GitHub skill covers repository, PR, Actions, and Codespaces workflows", () => {
  const skill = buildGitHubSkill({
    proxyId: "proxy-123",
    proxyKey: "px_live_test-key",
    serviceUrl: "https://example.test",
  });

  for (const section of ["Repository operations", "Pull request operations", "GitHub Actions operations", "Codespaces operations"]) {
    assert.ok(skill.includes(section), "missing section: " + section);
  }
  assert.match(skill, /Do not merge, close, or approve/);
  assert.match(skill, /Ask for confirmation first/);
});

test("GitHub skill keeps the existing proxy_request tool as its only MCP entry point", () => {
  const skill = buildGitHubSkill({
    proxyId: "proxy-123",
    proxyKey: "px_live_test-key",
    serviceUrl: "https://example.test",
  });

  assert.match(skill, /proxy_request/);
  assert.doesNotMatch(skill, /tools\/call.*github_/s);
});
