import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/authContext";
import { changeRelationship } from "../social/friendsApi";
import AppNav from "./AppNav";

afterEach(() => vi.unstubAllGlobals());

it("shows the Friends dot only while incoming requests are pending", async () => {
  let incoming: { id: string }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (path: string) => {
    if (path === "/api/room-invitations/unread") return Response.json({ unread: false });
    if (path === "/api/friends/requests") return Response.json({ incoming, outgoing: [{ id: "sent" }] });
    const handledId = path.split("/")[3];
    incoming = incoming.filter(({ id }) => id !== handledId);
    return new Response(null, { status: 204 });
  }));

  await act(async () => {
    render(
      <MemoryRouter>
        <AuthContext.Provider value={{
          account: { name: "A user", email: "user@example.test" },
          signedIn: true,
          loading: false,
          signIn: vi.fn(),
          signUp: vi.fn(),
          signOut: vi.fn(),
          updateAccount: vi.fn(),
        }}>
          <AppNav hasUnreadMessages={false} />
        </AuthContext.Provider>
      </MemoryRouter>,
    );
  });
  expect(screen.getByRole("link", { name: "Friends" })).toBeInTheDocument();

  incoming = [{ id: "first" }, { id: "second" }];
  await act(async () => window.dispatchEvent(new Event("focus")));
  const pendingLink = { name: /Friends.*pending friend requests/ };
  expect(screen.getByRole("link", pendingLink)).toBeInTheDocument();

  await act(async () => changeRelationship("first", true));
  expect(screen.getByRole("link", pendingLink)).toBeInTheDocument();

  await act(async () => changeRelationship("second", false));
  expect(screen.getByRole("link", { name: "Friends" })).toBeInTheDocument();
});

it("skips background polling while offline and resumes when online", async () => {
  const fetchMock = vi.fn(async (path: string) => {
    if (path === "/api/room-invitations/unread") return Response.json({ unread: true });
    if (path === "/api/friends/requests") return Response.json({ incoming: [{ id: "req-1" }], outgoing: [] });
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal("fetch", fetchMock);
  const onlineSpy = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);

  try {
    await act(async () => {
      render(
        <MemoryRouter>
          <AuthContext.Provider value={{
            account: { name: "A user", email: "user@example.test" },
            signedIn: true,
            loading: false,
            signIn: vi.fn(),
            signUp: vi.fn(),
            signOut: vi.fn(),
            updateAccount: vi.fn(),
          }}>
            <AppNav hasUnreadMessages={false} />
          </AuthContext.Provider>
        </MemoryRouter>,
      );
    });
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(fetchMock).not.toHaveBeenCalled();

    onlineSpy.mockReturnValue(true);
    await act(async () => window.dispatchEvent(new Event("online")));
    expect(fetchMock).toHaveBeenCalledWith("/api/room-invitations/unread", expect.any(Object));
    expect(fetchMock).toHaveBeenCalledWith("/api/friends/requests", expect.any(Object));
    expect(screen.getByRole("link", { name: /Rooms.*unread invitations/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Friends.*pending friend requests/ })).toBeInTheDocument();
  } finally {
    onlineSpy.mockRestore();
  }
});
