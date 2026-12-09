import { describe, expect, it } from "vitest";
import { createIdentityWatch, identityKey } from "./authIdentity";

const him = { user: { id: "u1", is_anonymous: false } };

describe("identityKey", () => {
  it("tells signed out, anonymous and durable apart", () => {
    expect(identityKey(null)).toBe("signed-out");
    expect(identityKey({ user: null })).toBe("signed-out");
    expect(identityKey({ user: { id: "u1", is_anonymous: true } })).toBe("u1:anonymous");
    expect(identityKey(him)).toBe("u1:durable");
  });
});

describe("createIdentityWatch", () => {
  it("keeps the cache when the tab comes back into view as the same person", () => {
    const changed = createIdentityWatch();
    expect(changed("INITIAL_SESSION", him)).toBe(false);
    // what auth-js sends each time the tab is shown again, and on a token refresh
    expect(changed("SIGNED_IN", him)).toBe(false);
    expect(changed("TOKEN_REFRESHED", him)).toBe(false);
    expect(changed("SIGNED_IN", him)).toBe(false);
    expect(changed("USER_UPDATED", him)).toBe(false);
  });

  it("drops it when someone signs out, signs in, or another person signs in", () => {
    const changed = createIdentityWatch();
    expect(changed("INITIAL_SESSION", null)).toBe(false);
    expect(changed("SIGNED_IN", him)).toBe(true);
    expect(changed("SIGNED_OUT", null)).toBe(true);
    expect(changed("SIGNED_IN", { user: { id: "u2", is_anonymous: false } })).toBe(true);
  });

  it("drops it when an anonymous session becomes a durable account, even with the same id", () => {
    const changed = createIdentityWatch();
    expect(changed("INITIAL_SESSION", { user: { id: "u1", is_anonymous: true } })).toBe(false);
    expect(changed("USER_UPDATED", him)).toBe(true);
  });

  it("drops it whatever the event is called, when it carries another person or no one", () => {
    const changed = createIdentityWatch();
    expect(changed("INITIAL_SESSION", him)).toBe(false);
    expect(changed("TOKEN_REFRESHED", { user: { id: "u2", is_anonymous: false } })).toBe(true);
    expect(changed("TOKEN_REFRESHED", null)).toBe(true);
  });

  it("is safe in the order the library really boots in: SIGNED_IN, then INITIAL_SESSION", () => {
    const changed = createIdentityWatch();
    expect(changed("SIGNED_IN", him)).toBe(true); // nothing on screen yet; an empty cache is dropped
    expect(changed("INITIAL_SESSION", him)).toBe(false);
    expect(changed("SIGNED_IN", him)).toBe(false);
  });

  it("notices a person who changed while the layout was unmounted, when the memory is the cache's", () => {
    const memory = {};
    const before = createIdentityWatch(memory);
    expect(before("INITIAL_SESSION", him)).toBe(false);
    // the layout unmounts; another tab signs in as someone else; the layout mounts again and subscribes afresh
    const after = createIdentityWatch(memory);
    expect(after("INITIAL_SESSION", { user: { id: "u2", is_anonymous: false } })).toBe(true);
    // and the same person coming back to a remounted layout keeps the cache
    const again = createIdentityWatch(memory);
    expect(again("INITIAL_SESSION", { user: { id: "u2", is_anonymous: false } })).toBe(false);
  });

  it("drops it when the first thing heard is not the opening session", () => {
    expect(createIdentityWatch()("SIGNED_IN", him)).toBe(true);
    expect(createIdentityWatch()("SIGNED_OUT", null)).toBe(true);
  });
});
