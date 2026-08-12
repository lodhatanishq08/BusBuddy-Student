export function markerOptions(kind, google) {
  if (kind === 'bus') {
    return {
      icon: {
        path: google.maps.SymbolPath.CIRCLE,
        scale: 18,
        fillColor: '#f6c900',
        fillOpacity: 1,
        strokeColor: '#080808',
        strokeWeight: 3,
      },
      label: {
        text: 'BUS',
        color: '#080808',
        fontSize: '10px',
        fontWeight: '900',
      },
      zIndex: 20,
    }
  }

  return {
    icon: {
      path: 'M 0,-24 C -13,-24 -24,-13 -24,0 C -24,18 0,36 0,36 C 0,36 24,18 24,0 C 24,-13 13,-24 0,-24 Z',
      scale: 0.82,
      fillColor: '#dc2626',
      fillOpacity: 1,
      strokeColor: '#ffffff',
      strokeWeight: 4,
      anchor: new google.maps.Point(0, 36),
      labelOrigin: new google.maps.Point(0, -6),
    },
    label: {
      text: '●',
      color: '#ffffff',
      fontSize: '18px',
      fontWeight: '900',
    },
    zIndex: 10,
  }
}
