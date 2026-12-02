'use client'

import Image, { type ImageLoader, type ImageProps } from 'next/image'

/**
 * Unsplash's API guidelines require hotlinking: the browser loads the photo from
 * images.unsplash.com, resized there through its imgix parameters, never through our image
 * optimizer. (A client component, because a loader function can't cross from the server.)
 */
const unsplashLoader: ImageLoader = ({ src, width, quality }) => {
  const url = new URL(src)
  url.searchParams.set('w', String(width))
  url.searchParams.set('q', String(quality ?? 75))
  url.searchParams.set('fit', 'max')
  url.searchParams.set('auto', 'format')
  return url.toString()
}

export function UnsplashImage({ alt, ...props }: Omit<ImageProps, 'loader'>) {
  return <Image {...props} alt={alt} loader={unsplashLoader} />
}
