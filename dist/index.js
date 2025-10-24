import { promises as fs } from "fs"
import path from "path"
import sharp from "sharp"
import { gzipSync } from "zlib"

const defaultOptions = {
  include: /\.html$/,
  formats: ['avif', 'webp'],
  quality: 85,
  outputDir: '/assets/images',
  widths: [800],  // Массив ширин (px) для responsive
  defaultSizes: '100vw',  // По умолчанию full-width; или шаблон с media-queries
  isRetinaSupport: true,
  lazyLoading: true,
  isDebugMode: false,
}

const colors = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  yellow: '\x1b[33m',
  white: '\x1b[37m',
  gray: '\x1b[90m',
}

const imageColors = [
  colors.cyan,
  colors.yellow,
  colors.blue,
  colors.magenta,
  colors.green,
  colors.white,
]

export function imgToPicture(userOptions = {}) {
  const options = { ...defaultOptions, ...userOptions }

  if (options.quality < 1 || options.quality > 100) {
    throw new Error('Quality must be between 1 and 100')
  }

  let config
  const processedImages = []
  const processedPartials = []
  const imageStats = []
  const imageCache = new Map()
  const imageMetadataCache = new Map()
  const memoryBuffers = new Map()
  const imageColorMap = new Map()

  const getColorForImage = (baseName) => {
    if (!imageColorMap.has(baseName)) {
      const colorIndex = imageColorMap.size % imageColors.length
      imageColorMap.set(baseName, imageColors[colorIndex])
    }

    return imageColorMap.get(baseName)
  }

  const extractAttributes = (imgTag) => {
    const attributes = {}
    const attrRegex = /(\w+)=["']([^"']*)["']/g
    let attrMatch

    while ((attrMatch = attrRegex.exec(imgTag)) !== null) {
      const [_, key, value] = attrMatch

      if (!['src', 'alt'].includes(key)) {
        attributes[key] = value
      }
    }

    return attributes
  }

  const getImageMetadata = async (imagePath) => {
    if (imageMetadataCache.has(imagePath)) {
      return imageMetadataCache.get(imagePath)
    }

    const metadata = await sharp(imagePath).metadata()
    const aspectRatio = metadata.height / metadata.width
    const metadataObj = {
      width: metadata.width,
      height: metadata.height,
      aspectRatio,
      isPortrait: metadata.height > metadata.width,
    }

    imageMetadataCache.set(imagePath, metadataObj)
    return metadataObj
  }

  const calculateHeight = (width, aspectRatio) => {
    return Math.round(width * aspectRatio)
  }

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} kB`

    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  }

  const getGzipSize = (buffer) => {
    try {
      const compressed = gzipSync(buffer)
      return compressed.length
    } catch {
      return 0
    }
  }

  const resolveImagePath = (src, baseDir) => {
    const projectRoot = path.resolve(config.root, '..')

    if (src.startsWith('/')) {
      return path.resolve(projectRoot, 'src', src.slice(1))
    } else {
      return path.resolve(baseDir, src)
    }
  }

  // Новая функция: Генерирует adaptive sizes на основе widths
  const generateAdaptiveSizes = (widths) => {
    if (typeof options.defaultSizes === 'string' && !options.defaultSizes.includes('%width')) {
      return options.defaultSizes;  // Если строка без %width — используем as-is (напр. '100vw')
    }
    // Автогенерация media-queries на основе widths (best practice)
    const breakpoints = widths.slice(0, -1);  // Все кроме последнего (max-width)
    const maxWidth = widths[widths.length - 1];
    let sizes = '';
    breakpoints.forEach((bp, index) => {
      const nextBp = widths[index + 1] || maxWidth;
      sizes += `(max-width: ${nextBp}px) ${bp}px, `;
    });
    sizes += `${maxWidth}px`;
    return sizes;
  };

  const generateImageVariants = async (imagePath, baseName, ext, metadata) => {
    const variants = []
    const formatTasks = []

    // Цикл по кастомным ширинам (из options.widths)
    for (const targetWidth of options.widths) {
      const targetHeight = calculateHeight(targetWidth, metadata.aspectRatio)

      // Для каждой ширины генерируем варианты по форматам
      for (const format of [...options.formats, ext]) {
        formatTasks.push(
          (async () => {
            const outputFilename = `${baseName}-${targetWidth}w.${format}`  // Именование с w-дескриптором
            const cacheKey = `${imagePath}-${targetWidth}-${format}`

            if (imageCache.has(cacheKey)) {
              return imageCache.get(cacheKey)
            }

            let buffer
            try {
              buffer = await sharp(imagePath)
                .resize({
                  width: targetWidth,
                  height: targetHeight,
                  withoutEnlargement: true,
                  fit: 'inside',
                })
                .toFormat(format, {
                  quality: options.quality,
                })
                .toBuffer()
            } catch (error) {
              console.warn(`Failed to process ${outputFilename}:`, error.message)
              return null
            }

            const resizedMetadata = await sharp(buffer).metadata()

            const variant = {
              buffer,
              finalPath: `${options.outputDir}/${outputFilename}`,
              targetWidth,  // Ширина для srcset (w-дескриптор)
              width: resizedMetadata.width,
              height: resizedMetadata.height,
              format,
              density: '1x',  // Упрощаем: все как 1x, фокус на ширинах
              aspectRatio: resizedMetadata.height / resizedMetadata.width,
              baseName: baseName,
            }

            imageCache.set(cacheKey, variant)
            memoryBuffers.set(variant.finalPath, buffer)

            if (options.isDebugMode) {
              console.log(
                `Generated ${outputFilename} (${variant.width}x${variant.height})`,
              )
            }

            return variant
          })(),
        )
      }

      // Если Retina включено — добавляем 2x для каждой ширины (опционально, для hi-dpi)
      if (options.isRetinaSupport) {
        for (const format of [...options.formats, ext]) {
          formatTasks.push(
            (async () => {
              const retinaWidth = targetWidth * 2
              const retinaHeight = calculateHeight(retinaWidth, metadata.aspectRatio)
              const outputFilename = `${baseName}-${targetWidth}w@2x.${format}`  // @2x для Retina
              const cacheKey = `${imagePath}-${retinaWidth}-${format}`

              if (imageCache.has(cacheKey)) {
                return imageCache.get(cacheKey)
              }

              let buffer
              try {
                buffer = await sharp(imagePath)
                  .resize({
                    width: retinaWidth,
                    height: retinaHeight,
                    withoutEnlargement: true,
                    fit: 'inside',
                  })
                  .toFormat(format, {
                    quality: options.quality,
                  })
                  .toBuffer()
              } catch (error) {
                console.warn(`Failed to process ${outputFilename}:`, error.message)
                return null
              }

              const resizedMetadata = await sharp(buffer).metadata()

              const variant = {
                buffer,
                finalPath: `${options.outputDir}/${outputFilename}`,
                targetWidth: retinaWidth,  // 2x ширина
                width: resizedMetadata.width,
                height: resizedMetadata.height,
                format,
                density: '2x',
                aspectRatio: resizedMetadata.aspectRatio,
                baseName: baseName,
              }

              imageCache.set(cacheKey, variant)
              memoryBuffers.set(variant.finalPath, buffer)

              if (options.isDebugMode) {
                console.log(
                  `Generated Retina ${outputFilename} (${variant.width}x${variant.height})`,
                )
              }

              return variant
            })(),
          )
        }
      }
    }

    const results = await Promise.allSettled(formatTasks)

    results.forEach((result) => {
      if (result.status === 'fulfilled' && result.value) {
        variants.push(result.value)
      } else if (options.isDebugMode && result.status === 'rejected') {
        console.warn('Failed to generate variant:', result.reason)
      }
    })

    return variants
  }

  const processImagesInContent = async (content, baseDir, fileId) => {
    const imgRegex = /<img[^>]+src="([^">]+\.(jpg|jpeg|png))"[^>]*>/gi
    let modifiedContent = content
    let hasChanges = false

    if (baseDir.includes('partials')) {
      baseDir = baseDir.replace('partials', '')
    }

    const matches = []
    let match
    while ((match = imgRegex.exec(content)) !== null) {
      matches.push(match)
    }

    if (matches.length > 0 && options.isDebugMode) {
      console.log(`Found ${matches.length} images in ${path.basename(fileId)}`)
    }

    for (const match of matches) {
      const [fullMatch, src, originalExt] = match

      if (
        src.startsWith('http') ||
        src.startsWith('data:') ||
        src.startsWith('/')
      ) {
        continue
      }

      try {
        const imagePath = resolveImagePath(src, baseDir)

        try {
          await fs.access(imagePath)
        } catch {
          if (options.isDebugMode) {
            console.warn(`Image file not found: ${imagePath}`)
          }
          continue
        }

        const metadata = await getImageMetadata(imagePath)
        const imageBaseName = path.basename(src, path.extname(src))

        const variants = await generateImageVariants(
          imagePath,
          imageBaseName,
          originalExt,
          metadata,
        )
        processedImages.push(...variants)

        variants.forEach((variant) => {
          const size = variant.buffer.length
          const gzipSize = getGzipSize(variant.buffer)
          imageStats.push({
            path: variant.finalPath,
            size,
            gzipSize,
            format: variant.format,
            density: variant.density,
            baseName: variant.baseName,
          })
        })

        const formatGroups = {}
        variants.forEach((variant) => {
          if (!formatGroups[variant.format]) {
            formatGroups[variant.format] = []
          }
          formatGroups[variant.format].push(variant)
        })

        // Для каждого формата: srcset с w-дескрипторами (группируем по ширине)
        const sourceTags = []
        for (const format of options.formats) {
          if (formatGroups[format]) {
            const widthVariants = formatGroups[format]
            const srcset = widthVariants
              .map((v) => `${v.finalPath} ${v.targetWidth}w`)  // w-дескриптор
              .join(', ')
            sourceTags.push(
              `  <source type="image/${format}" srcset="${srcset}" sizes="${generateAdaptiveSizes(options.widths)}">`,  // ← Adaptive sizes!
            )
          }
        }

        const originalFormatVariants = formatGroups[originalExt] || []
        const originalSrcset = originalFormatVariants
          .map((variant) => `${variant.finalPath} ${variant.targetWidth}w`)
          .join(', ')

        const altMatch = fullMatch.match(/alt="([^"]*)"/)
        const alt = altMatch ? altMatch[1] : ''
        const otherAttributes = Object.entries(extractAttributes(fullMatch))
          .map(([key, value]) => `${key}="${value}"`)
          .join(' ')

        const imgSrcVariant =
          originalFormatVariants.find((v) => v.targetWidth === options.widths[0]) ||
          originalFormatVariants[0]

        const adaptiveSizes = generateAdaptiveSizes(options.widths);  // ← Используем adaptive
        const baseWidth = options.widths[0];  // Для width/height атрибутов

        const pictureHtml = `<picture>
                                    ${sourceTags.join('\n')}
                                      <img src="${imgSrcVariant?.finalPath || src}" 
                                           ${originalSrcset ? `srcset="${originalSrcset}"` : ''}
                                           sizes="${adaptiveSizes}" 
                                           decoding="async"
                                           loading="${options.lazyLoading ? 'lazy' : 'eager'}" 
                                           width="${baseWidth}" 
                                           height="${calculateHeight(baseWidth, metadata.aspectRatio)}" 
                                           alt="${alt}" 
                                           ${otherAttributes}>
                                    </picture>`

        modifiedContent = modifiedContent.replace(fullMatch, pictureHtml)
        hasChanges = true
      } catch (error) {
        if (options.isDebugMode) {
          console.warn(`Skipping image ${src}: ${error.message}`)
        }
      }
    }

    return hasChanges ? modifiedContent : content
  }

  const processPartials = async (content, baseDir) => {
    const loadRegex = /<load\s+src="([^"]+\.html)"\s*\/>/gi
    let modifiedContent = content
    let hasChanges = false

    let match
    while ((match = loadRegex.exec(content)) !== null) {
      const [fullMatch, partialPath] = match

      if (processedPartials.includes(partialPath)) {
        continue
      }

      try {
        const partialFilePath = resolveImagePath(partialPath, baseDir)

        try {
          await fs.access(partialFilePath)
        } catch {
          if (options.isDebugMode) {
            console.warn(`Partial file not found: ${partialFilePath}`)
          }
          continue
        }

        const partialContent = await fs.readFile(partialFilePath, 'utf-8')

        const processedPartial = await processPartials(
          partialContent,
          path.dirname(partialFilePath),
          partialFilePath,
        )
        const finalPartial = await processImagesInContent(
          processedPartial,
          path.dirname(partialFilePath),
          partialFilePath,
        )

        modifiedContent = modifiedContent.replace(fullMatch, finalPartial)
        hasChanges = true
        processedPartials.push(partialPath)

        if (options.isDebugMode) {
          console.log(`Processed partial: ${partialPath}`)
        }
      } catch (error) {
        if (options.isDebugMode) {
          console.warn(
            `Error processing partial ${partialPath}:`,
            error.message,
          )
        }
      }
    }

    return hasChanges ? modifiedContent : content
  }

  return {
    name: 'vite-plugin-html-img-to-picture',

    async configResolved(resolvedConfig) {
      config = resolvedConfig

      if (options.isDebugMode) {
        console.log(
          `${colors.bold}HTML Image Converter ${colors.reset}initialized`,
        )
      }
    },

    async transform(code, id) {
      if (!options.include.test(id)) return null
      if (id.includes('node_modules')) return null

      try {
        const baseDir = path.dirname(id)

        let processedContent = await processPartials(code, baseDir)
        processedContent = await processImagesInContent(
          processedContent,
          baseDir,
          id,
        )

        if (processedContent !== code) {
          return {
            code: processedContent,
            map: null,
          }
        }

        return null
      } catch (error) {
        console.error('Error in vite-html-image-optimizer:', error)
        return null
      }
    },

    async writeBundle() {
      const distDir = config.build.outDir || 'dist'  // Фикс: используем outDir Vite
      const fullDistPath = path.resolve(config.root, distDir)  // Резолв от корня проекта

      if (processedImages.length > 0) {
        console.log(
          `Writing ${processedImages.length} optimized images to dist...`,
        )
      }

      for (const image of processedImages) {
        try {
          const destPath = path.join(fullDistPath, image.finalPath.replace(/^\//, ''))  // Убираем ведущий / из outputDir
          await fs.mkdir(path.dirname(destPath), { recursive: true })
          await fs.writeFile(destPath, image.buffer)
        } catch (error) {
          console.warn(
            `Failed to write image ${image.finalPath}:`,
            error.message,
          )
        }
      }
    },

    async closeBundle() {
      if (imageStats.length > 0) {
        console.log('\nOptimized images:')

        const maxPathLength = Math.max(
          ...imageStats.map((stat) => stat.path.length),
        )
        const maxSizeLength = Math.max(
          ...imageStats.map((stat) => formatFileSize(stat.size).length),
        )

        imageStats.sort((a, b) => a.baseName.localeCompare(b.baseName))

        imageStats.forEach((stat) => {
          const sizeFormatted = formatFileSize(stat.size)
          const gzipFormatted = formatFileSize(stat.gzipSize)
          const pathPadding = ' '.repeat(maxPathLength - stat.path.length)
          const sizePadding = ' '.repeat(maxSizeLength - sizeFormatted.length)
          const imageColor = getColorForImage(stat.baseName)

          console.log(
            `${colors.gray}dist${colors.reset}` +  // Без "../"
              `${imageColor}${stat.path}${colors.reset}` +
              `${pathPadding}  ` +
              `${colors.dim}${sizePadding}${colors.bold}${sizeFormatted}${colors.reset}${colors.dim} │ gzip: ${gzipFormatted}${colors.reset}`,
          )
        })
        console.log('')
      }

      imageCache.clear()
      imageMetadataCache.clear()
      memoryBuffers.clear()
      imageColorMap.clear()
    },
  }
}
