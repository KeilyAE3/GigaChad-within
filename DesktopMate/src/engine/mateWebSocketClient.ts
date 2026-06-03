export type MateWebSocketStatus = "idle" | "connecting" | "open" | "closed" | "error";

type MessageListener = (message: unknown) => void;

class MateWebSocketClient {
  private socket: WebSocket | null = null;
  private status: MateWebSocketStatus = "idle";
  private readonly listeners = new Set<MessageListener>();

  connect(url: string) {
    if (this.socket && (this.status === "connecting" || this.status === "open")) return;

    this.disconnect();
    this.status = "connecting";

    try {
      const socket = new WebSocket(url);
      this.socket = socket;

      socket.addEventListener("open", () => {
        if (this.socket === socket) this.status = "open";
      });

      socket.addEventListener("message", (event) => {
        if (typeof event.data !== "string") return;

        try {
          const parsed = JSON.parse(event.data) as unknown;
          for (const listener of this.listeners) listener(parsed);
        } catch {
          // External modules should send JSON only. Invalid frames are ignored for MVP stability.
        }
      });

      socket.addEventListener("close", () => {
        if (this.socket === socket) {
          this.socket = null;
          this.status = "closed";
        }
      });

      socket.addEventListener("error", () => {
        if (this.socket === socket) this.status = "error";
      });
    } catch {
      this.socket = null;
      this.status = "error";
    }
  }

  disconnect() {
    const socket = this.socket;
    this.socket = null;

    if (!socket) {
      if (this.status !== "idle") this.status = "closed";
      return;
    }

    try {
      socket.close();
    } catch {
      // Closing an already-failed socket should not affect the app.
    }

    this.status = "closed";
  }

  send(data: unknown) {
    if (!this.socket || this.status !== "open") return;
    this.socket.send(JSON.stringify(data));
  }

  subscribe(listener: MessageListener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getStatus() {
    return this.status;
  }

  // TODO: Add opt-in reconnect policy after the backend protocol is stable.
}

export const mateWebSocketClient = new MateWebSocketClient();
