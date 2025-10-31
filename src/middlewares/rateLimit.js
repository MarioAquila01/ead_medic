let last = 0;
export default function rateLimit(minGapMs = 500) {
  return (req, _res, next) => {
    const now = Date.now();
    if (now - last < minGapMs) {
      setTimeout(next, minGapMs - (now - last));
    } else next();
    last = Date.now();
  };
}
