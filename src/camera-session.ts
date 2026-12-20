export type CameraState = 'off' | 'starting' | 'live' | 'error';

/** A permission prompt cannot be aborted; invalidate it and dispose late streams. */
export class CameraSession {
  private revision = 0;
  invalidate() { return ++this.revision; }
  current(revision: number) { return this.revision === revision; }
  accept(revision: number, stream: {getTracks(): {stop(): void}[]}) {
    if (this.current(revision)) return true;
    stream.getTracks().forEach(track => track.stop());
    return false;
  }
}
