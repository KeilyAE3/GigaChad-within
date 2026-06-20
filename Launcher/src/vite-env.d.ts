/// <reference types="vite/client" />

interface Window {
  launcher?: {
    quit: () => Promise<void>;
  };
}
