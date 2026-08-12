export function markerIcon(kind, google) {
  const svg = kind === 'bus' ? busSvg() : stopSvg()
  const anchor = kind === 'bus' ? [26, 26] : [18, 42]
  const scaledSize = kind === 'bus' ? [52, 52] : [36, 42]

  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(scaledSize[0], scaledSize[1]),
    anchor: new google.maps.Point(anchor[0], anchor[1]),
  }
}

function busSvg() {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 52 52">
      <circle cx="26" cy="26" r="25" fill="#f6c900" stroke="#ffffff" stroke-width="4"/>
      <rect x="14" y="12" width="24" height="28" rx="6" fill="#080808"/>
      <rect x="17" y="16" width="18" height="10" rx="2" fill="#ffffff"/>
      <circle cx="20" cy="36" r="3" fill="#f6c900"/>
      <circle cx="32" cy="36" r="3" fill="#f6c900"/>
      <path d="M19 29h14" stroke="#f6c900" stroke-width="3" stroke-linecap="round"/>
    </svg>
  `
}

function stopSvg() {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="36" height="42" viewBox="0 0 36 42">
      <path d="M18 41s15-14.2 15-25A15 15 0 1 0 3 16c0 10.8 15 25 15 25Z" fill="#dc2626" stroke="#ffffff" stroke-width="3"/>
      <circle cx="18" cy="16" r="6" fill="#ffffff"/>
      <circle cx="18" cy="16" r="2.5" fill="#dc2626"/>
    </svg>
  `
}
