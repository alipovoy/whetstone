interface Downloads {
  save(request: { filename: string; data: string }): Promise<unknown>
}

// The artifact's frame refuses a download the page starts: its host saves the file once the
// viewer confirms, and the viewer may decline.
export async function saveFile(text: string, name: string): Promise<void> {
  if (TARGET === 'artifact') {
    const downloads = (await window.claude?.use('downloads')) as Downloads | null | undefined
    if (!downloads) throw new Error('Saving a file is not available here.')
    try {
      await downloads.save({ filename: name, data: text })
    } catch (error) {
      const { code, message } = error as { code?: string; message?: string }
      if (code !== 'declined')
        throw new Error(`The file was not saved: ${message ?? code}`, { cause: error })
    }
    return
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url))
}
