// claude.ai's capabilities reject with { code, message }, not an Error.
export const errorText = (error: unknown): string => {
  if (error instanceof Error) return error.message
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' ? message : String(error)
}
