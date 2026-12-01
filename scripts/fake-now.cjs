/**
 * For screenshots only: shifts this Node process's clock so "now" is FAKE_NOW
 * (an ISO time), and it keeps ticking from there. Preload it:
 *
 *   FAKE_NOW=2027-01-26T10:00:00+02:00 NODE_OPTIONS="--require ./scripts/fake-now.cjs" npm run dev
 *
 * Never loaded by the app itself.
 */
const target = process.env.FAKE_NOW;
if (target) {
  const offset = new Date(target).getTime() - Date.now();
  if (Number.isNaN(offset)) throw new Error("FAKE_NOW is not a date");
  const RealDate = Date;
  class ShiftedDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + offset);
      else super(...args);
    }
    static now() {
      return RealDate.now() + offset;
    }
  }
  globalThis.Date = ShiftedDate;
}
