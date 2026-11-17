'use client'
import { useState } from 'react'
import { Download } from 'lucide-react'

interface DownloadEvidenButtonProps {
  unit?: 'UP' | 'UK'
  label?: string
}

export function DownloadEvidenButton({ unit, label }: DownloadEvidenButtonProps) {
  const [loading, setLoading] = useState(false)

  const handleDownload = async () => {
    setLoading(true)
    try {
      const url = unit
        ? `/api/export/download?unit=${unit}`
        : '/api/export/download'

      const res = await fetch(url)
      if (!res.ok) throw new Error('Gagal download')

      const blob = await res.blob()
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = `SIDOKU_Export_${new Date().toISOString().split('T')[0]}.zip`
      link.click()
      URL.revokeObjectURL(link.href)
    } catch (e) {
      alert('Download gagal, coba lagi.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <button
      onClick={handleDownload}
      disabled={loading}
      className="flex items-center gap-2 px-4 py-2 bg-[#1E3A8A] text-white rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors"
    >
      <Download size={16} />
      {loading ? 'Menyiapkan ZIP...' : label ?? 'Download Semua Eviden'}
    </button>
  )
}