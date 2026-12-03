import * as React from "react"
import { createRoot } from "react-dom/client"

export function mountHeroActions(element: HTMLElement) {
  createRoot(element).render(
    <>
      <a className="nv-button nv-button--primary" href="#projects">
        <span>Explore Projects</span>
        <span className="nv-button__mark" aria-hidden="true">↓</span>
      </a>
      <a className="nv-button nv-button--quiet" href="#about">
        <span>About Neurovant</span>
        <span className="nv-button__mark" aria-hidden="true">↗</span>
      </a>
    </>,
  )
}
