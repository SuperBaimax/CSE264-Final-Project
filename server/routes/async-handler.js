// Express 4 forwards synchronous errors. Route asynchronous failures through
// the same error middleware so individual endpoints only handle expected cases.
export default function asyncHandler(handler) {
  return (req, res, next) => handler(req, res, next).catch(next)
}
