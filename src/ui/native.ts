/** What the desktop app (Electron) offers the page. */
export interface Desktop { quit(): void; toggleFullscreen(): void }
declare global {
  interface Window {
    desktop?: Desktop;
    /** Called by the Android app when its back button is pressed. False: nothing to go back from, the app may leave the screen. */
    systemBack?(): boolean;
  }
}

type Place = Pick<Location, 'protocol' | 'hostname'>;
/** The Android app serves the game from https://localhost, always on the whole screen. */
export const inPhoneApp = (at: Place) => at.protocol === 'https:' && at.hostname === 'localhost';

/** Offline play is for the site: not inside a frame, not over http, and the packaged apps already carry the game with them. */
export const wantsWorker = (at: Place, framed: boolean, desktop: boolean) => at.protocol === 'https:' && !framed && !desktop && !inPhoneApp(at);

/** What a back button does now. `depth` counts the open screens, the title itself included. */
export type BackStep = 'cancel' | 'close' | 'pause' | 'leave';
export const backStep = (now: { broken: boolean; listening: boolean; title: boolean; depth: number }): BackStep =>
  now.broken ? 'leave' : now.listening ? 'cancel' : now.depth > (now.title ? 1 : 0) ? 'close' : now.title ? 'leave' : 'pause';
