// The SomeShelf mark: a book whose page edges are also the holes of a film strip.
// Drawn with fill="currentColor" so the color follows the `text-*` class passed
// in (an <img> can't inherit that). It is only used small, so this is the version
// with two notches; the full mark, with three, is in /shelf.svg and /shelf-logo.svg.
export default function ShelfLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="176 218 320 320" fill="currentColor" role="img" aria-label="SomeShelf" className={className}>
      <path d="M326.8 244.5C337 240.3 349 240.3 359.4 244L486.7 291C491.8 293 491.8 299.9 487 301.9L360 352C343.5 358.6 333.2 373 333.2 389V405L202.6 358.1C174.5 347.5 174.5 310.5 201.6 298.5Z" />
      <path d="M200.5 386.5L312 425.4C323.5 429 334 428.6 345 423.6L414.8 393.6C423 390.2 431.2 395.6 431.2 404.5V454C431.2 468.5 423 480 410.2 485.5L354.4 509.4C342 515.4 328.5 515.8 315.1 511.5L195.7 468.6C187 465.2 182 458 182 449.5V399C182 389.5 191 383.4 200.5 386.5Z" />
      <path d="M480.2 327.4L460 335.5C454 338 451.2 342.5 451.2 348.5V384.5C451.2 391 456 394.1 461.5 391.8L480 384.6C487 381.7 490.7 377 490.7 370V335C490.7 328.2 485.5 325.3 480.2 327.4Z" />
      <path d="M480.2 405.1L460 413.2C454 415.7 451.2 420.2 451.2 426.2V462.2C451.2 468.7 456 471.8 461.5 469.5L480 462.3C487 459.4 490.7 454.7 490.7 447.7V412.7C490.7 405.9 485.5 403 480.2 405.1Z" />
    </svg>
  )
}
