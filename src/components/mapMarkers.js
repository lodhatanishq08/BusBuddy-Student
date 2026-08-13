export function createOverlayMarker({ google, map, position, title, kind, label }) {
  const markerNode = document.createElement('div')
  markerNode.className = kind === 'bus' ? 'google-overlay-marker bus-overlay-marker' : 'google-overlay-marker stop-overlay-marker'
  markerNode.title = title
  markerNode.setAttribute('role', 'img')
  markerNode.setAttribute('aria-label', title)

  if (kind === 'bus') {
    markerNode.appendChild(createBusBadge(label))
  } else {
    markerNode.appendChild(document.createElement('span'))
  }

  class OverlayMarker extends google.maps.OverlayView {
    constructor() {
      super()
      this.position = position
      this.node = markerNode
    }

    onAdd() {
      this.getPanes().overlayMouseTarget.appendChild(this.node)
    }

    draw() {
      const projection = this.getProjection()
      if (!projection) return
      const point = projection.fromLatLngToDivPixel(new google.maps.LatLng(this.position.lat, this.position.lng))
      if (!point) return
      const anchor = kind === 'stop' ? 'translate(-50%, -100%) rotate(-45deg)' : 'translate(-50%, -100%)'
      this.node.style.transform = `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px) ${anchor}`
    }

    onRemove() {
      this.node.remove()
    }

    setPosition(nextPosition) {
      this.position = nextPosition
      this.draw()
    }

    setTitle(nextTitle) {
      this.node.title = nextTitle
      this.node.setAttribute('aria-label', nextTitle)
    }

    setLabel(nextLabel) {
      if (kind !== 'bus') return
      const labelNode = this.node.querySelector('.bus-marker-plate')
      if (labelNode) labelNode.textContent = busLabel(nextLabel)
    }
  }

  const marker = new OverlayMarker()
  marker.setMap(map)
  return marker
}

function createBusBadge(label) {
  const fragment = document.createDocumentFragment()

  const inner = document.createElement('div')
  inner.className = 'bus-marker-inner'

  const bus = document.createElement('div')
  bus.className = 'bus-marker-symbol'
  bus.appendChild(document.createElement('span'))
  bus.appendChild(document.createElement('span'))
  inner.appendChild(bus)

  const plate = document.createElement('div')
  plate.className = 'bus-marker-plate'
  plate.textContent = busLabel(label)

  fragment.appendChild(inner)
  fragment.appendChild(plate)

  return fragment
}

function busLabel(label) {
  return `BUS ${label || ''}`.trim()
}
