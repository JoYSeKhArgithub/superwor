// lib/supabase.ts
import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export async function uploadMeetingFile(
  file: File,
  setProgress?: (progress: number) => void
): Promise<string> {
  const filePath = `meetings/${Date.now()}_${file.name}`

  const { data, error } = await supabase
    .storage
    .from('meetings')
    .createSignedUploadUrl(filePath)

  if (error || !data) throw error || new Error('Failed to get signed upload URL')

  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', data.signedUrl)

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && setProgress) {
        const progress = Math.round((event.loaded / event.total) * 100)
        setProgress(progress)
      }
    }

    xhr.onload = () => {
      if (xhr.status === 200) {
        const { publicUrl } = supabase
          .storage
          .from('meetings')
          .getPublicUrl(filePath).data
        resolve(publicUrl)
      } else {
        reject(new Error(`Upload failed with status ${xhr.status}`))
      }
    }

    xhr.onerror = () => reject(new Error('Network error during upload'))

    xhr.send(file)
  })
}
