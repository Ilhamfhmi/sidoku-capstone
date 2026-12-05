import { supabase } from '@/lib/supabase'
import JSZip from 'jszip'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const unitFilter = searchParams.get('unit')

  let query = supabase
    .from('audit_documents')
    .select('unit, category_code, category_name, item_code, nama_eviden, file_url, file_urls, status')
    .order('item_code', { ascending: true })

  if (unitFilter) {
    query = query.eq('unit', unitFilter)
  }

  const { data: documents, error } = await query

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Sort by item_code secara natural (01, 02, 03... bukan acak)
  const sorted = (documents || []).sort((a, b) => a.item_code.localeCompare(b.item_code, undefined, { numeric: true, sensitivity: 'base' }))

  const zip = new JSZip()
  const tanggal = new Date().toISOString().split('T')[0]

  for (const doc of sorted) {
    const unitNama = doc.unit || 'Unknown'
    const aspekNama = `${doc.category_code} - ${doc.category_name}`
    const butirNama = `${doc.item_code} - ${doc.nama_eviden || doc.item_code}`
    const folderPath = `${unitNama}/${aspekNama}/${butirNama}`

    const fileUrls: string[] = []
    if (doc.file_urls && Array.isArray(doc.file_urls)) {
      fileUrls.push(...doc.file_urls.filter(Boolean))
    } else if (doc.file_url) {
      fileUrls.push(doc.file_url)
    }

    if (fileUrls.length === 0) {
      const placeholder = 'Butir ini belum ada file yang diunggah.\nKode: ' + doc.item_code + '\nNama: ' + (doc.nama_eviden || doc.item_code);
      zip.folder(folderPath)?.file('[BELUM_DIUNGGAH].txt', placeholder);
    } else {
      for (const url of fileUrls) {
        try {
          const res = await fetch(url)
          if (!res.ok) continue
          const buffer = await res.arrayBuffer()
          const filename = decodeURIComponent(url.split('/').pop()?.split('?')[0] || 'file')
          zip.folder(folderPath)?.file(filename, buffer)
        } catch (e) {
          console.error(`Gagal fetch: ${url}`, e)
        }
      }
    }
  }

  const zipBuffer = await zip.generateAsync({ type: 'arraybuffer' })

  return new NextResponse(zipBuffer, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="SIDOKU_Export_${tanggal}.zip"`,
    },
  })
}