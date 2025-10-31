export default function errorMiddleware(err, req, res, _next) {
  console.error("ERR:", err);
  res.status(500).json({ ok: false, error: err.message || "Internal Error" });
}
