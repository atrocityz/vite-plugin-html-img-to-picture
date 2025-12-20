import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { imgToPicture } from '../src/index.js'
import { promises as fs } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

describe('Image Processing', () => {
  let plugin
  let tempDir
  let mockConfig

  beforeEach(async () => {
    mockConfig = {
      root: __dirname,
      build: { outDir: 'dist' }
    }

    plugin = imgToPicture({
      formats: ['webp', 'avif'],
      quality: 85,
      outputDir: '/assets/images',
      isRetinaSupport: true,
    })

    // Create a temporary directory for test outputs
    tempDir = path.join(__dirname, 'temp-output')
    await fs.mkdir(tempDir, { recursive: true })
  })

  afterEach(async () => {
    // Clean up temp directory
    try {
      await fs.rm(tempDir, { recursive: true, force: true })
    } catch (error) {
      // Ignore errors during cleanup
    }
  })

  describe('Image Metadata', () => {
    it('should correctly read image dimensions', async () => {
      const imagePath = path.join(__dirname, 'fixtures', 'images', 'test.png')
      const metadata = await sharp(imagePath).metadata()

      expect(metadata.width).toBe(300)
      expect(metadata.height).toBe(300)
    })

    it('should detect portrait orientation', async () => {
      const imagePath = path.join(__dirname, 'fixtures', 'images', 'portrait.png')
      const metadata = await sharp(imagePath).metadata()

      expect(metadata.height).toBeGreaterThan(metadata.width)
    })

    it('should calculate correct aspect ratio', async () => {
      const imagePath = path.join(__dirname, 'fixtures', 'images', 'test.png')
      const metadata = await sharp(imagePath).metadata()
      const aspectRatio = metadata.height / metadata.width

      expect(aspectRatio).toBe(1) // Square image
    })
  })

  describe('Image Output Paths', () => {
    it('should generate correct output paths for formats', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('/assets/images/test.webp')
      expect(result.code).toContain('/assets/images/test.avif')
      expect(result.code).toContain('/assets/images/test.png')
    })

    it('should generate retina variant paths', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('/assets/images/test@2x.webp')
      expect(result.code).toContain('/assets/images/test@2x.avif')
      expect(result.code).toContain('/assets/images/test@2x.png')
    })
  })

  describe('Image Format Conversion', () => {
    it('should handle WebP format', async () => {
      const plugin = imgToPicture({
        formats: ['webp'],
        quality: 85,
      })

      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('type="image/webp"')
      expect(result.code).toContain('/assets/images/test.webp')
    })

    it('should handle AVIF format', async () => {
      const plugin = imgToPicture({
        formats: ['avif'],
        quality: 85,
      })

      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('type="image/avif"')
      expect(result.code).toContain('/assets/images/test.avif')
    })

    it('should handle multiple formats', async () => {
      const plugin = imgToPicture({
        formats: ['webp', 'avif'],
        quality: 85,
      })

      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('type="image/webp"')
      expect(result.code).toContain('type="image/avif"')
    })
  })

  describe('Image Quality', () => {
    it('should accept quality setting', async () => {
      const plugin = imgToPicture({ quality: 90 })
      expect(plugin).toBeDefined()
    })

    it('should use default quality when not specified', async () => {
      const plugin = imgToPicture()
      expect(plugin).toBeDefined()
    })
  })

  describe('Image Width and Height', () => {
    it('should include width and height attributes', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toMatch(/width="\d+"/)
      expect(result.code).toMatch(/height="\d+"/)
    })

    it('should calculate correct dimensions for retina images', async () => {
      const plugin = imgToPicture({
        isRetinaSupport: true,
      })

      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      // Original image is 300x300, should be divided by 2 for retina support
      expect(result.code).toContain('width="150"')
      expect(result.code).toContain('height="150"')
    })
  })

  describe('Multiple Images in Single HTML', () => {
    it('should process all images independently', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'multiple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('/assets/images/test.webp')
      expect(result.code).toContain('/assets/images/small.webp')
      expect(result.code).toContain('/assets/images/portrait.webp')
    })

    it('should preserve unique attributes for each image', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'multiple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('alt="test image"')
      expect(result.code).toContain('alt="small image"')
      expect(result.code).toContain('alt="portrait image"')
      expect(result.code).toContain('class="hero"')
      expect(result.code).toContain('id="small-img"')
    })
  })

  describe('Source Tag Order', () => {
    it('should place modern formats before fallback', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()

      // Check that source tags come before img tag
      const avifIndex = result.code.indexOf('type="image/avif"')
      const webpIndex = result.code.indexOf('type="image/webp"')
      const imgIndex = result.code.indexOf('<img')

      expect(avifIndex).toBeGreaterThan(-1)
      expect(webpIndex).toBeGreaterThan(-1)
      expect(imgIndex).toBeGreaterThan(-1)
      expect(avifIndex).toBeLessThan(imgIndex)
      expect(webpIndex).toBeLessThan(imgIndex)
    })
  })

  describe('Srcset Generation', () => {
    it('should generate proper srcset format', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      // Should contain srcset with 1x and 2x descriptors
      expect(result.code).toMatch(/srcset="[^"]*\s1x[^"]*"/)
      expect(result.code).toMatch(/srcset="[^"]*\s2x[^"]*"/)
    })
  })
})

