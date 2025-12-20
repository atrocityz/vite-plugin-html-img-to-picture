import { describe, it, expect, beforeEach } from 'vitest'
import { imgToPicture } from '../src/index.js'
import { promises as fs } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

describe('imgToPicture Plugin', () => {
  let mockConfig

  beforeEach(() => {
    mockConfig = {
      root: __dirname,
      build: { outDir: 'dist' }
    }
  })

  describe('Plugin Configuration', () => {
    it('should create a plugin with default options', () => {
      const plugin = imgToPicture()

      expect(plugin).toBeDefined()
      expect(plugin.name).toBe('vite-plugin-html-img-to-picture')
      expect(plugin.transform).toBeDefined()
      expect(plugin.writeBundle).toBeDefined()
      expect(plugin.closeBundle).toBeDefined()
      expect(plugin.configResolved).toBeDefined()
    })

    it('should create a plugin with custom options', () => {
      const customOptions = {
        formats: ['webp'],
        quality: 90,
        outputDir: '/custom/path',
        isRetinaSupport: false,
        lazyLoading: false,
      }

      const plugin = imgToPicture(customOptions)
      expect(plugin).toBeDefined()
      expect(plugin.name).toBe('vite-plugin-html-img-to-picture')
    })

    it('should throw error for invalid quality value', () => {
      expect(() => imgToPicture({ quality: 0 })).toThrow('Quality must be between 1 and 100')
      expect(() => imgToPicture({ quality: 101 })).toThrow('Quality must be between 1 and 100')
      expect(() => imgToPicture({ quality: -5 })).toThrow('Quality must be between 1 and 100')
    })

    it('should accept valid quality values', () => {
      expect(() => imgToPicture({ quality: 1 })).not.toThrow()
      expect(() => imgToPicture({ quality: 50 })).not.toThrow()
      expect(() => imgToPicture({ quality: 100 })).not.toThrow()
    })
  })

  describe('Plugin Hooks', () => {
    it('should have configResolved hook', () => {
      const plugin = imgToPicture()
      expect(typeof plugin.configResolved).toBe('function')
    })

    it('should have transform hook', () => {
      const plugin = imgToPicture()
      expect(typeof plugin.transform).toBe('function')
    })

    it('should have writeBundle hook', () => {
      const plugin = imgToPicture()
      expect(typeof plugin.writeBundle).toBe('function')
    })

    it('should have closeBundle hook', () => {
      const plugin = imgToPicture()
      expect(typeof plugin.closeBundle).toBe('function')
    })
  })

  describe('HTML File Detection', () => {
    let plugin

    beforeEach(() => {
      plugin = imgToPicture()
    })

    it('should process HTML files', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'external.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      // External images should not be transformed, so result should be null
      expect(result).toBeNull()
    })

    it('should ignore non-HTML files', async () => {
      await plugin.configResolved(mockConfig)

      const result = await plugin.transform('console.log("test")', '/test.js')
      expect(result).toBeNull()
    })

    it('should ignore node_modules', async () => {
      await plugin.configResolved(mockConfig)

      const result = await plugin.transform('<html></html>', '/node_modules/test.html')
      expect(result).toBeNull()
    })
  })

  describe('Image Transformation', () => {
    let plugin

    beforeEach(() => {
      plugin = imgToPicture({
        formats: ['webp', 'avif'],
        quality: 85,
        outputDir: '/assets/images',
        isRetinaSupport: true,
        lazyLoading: true,
      })
    })

    it('should transform simple img tag to picture', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('<picture>')
      expect(result.code).toContain('</picture>')
      expect(result.code).toContain('type="image/webp"')
      expect(result.code).toContain('type="image/avif"')
    })

    it('should include srcset with retina support', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('srcset=')
      expect(result.code).toContain('1x')
      expect(result.code).toContain('2x')
    })

    it('should add loading="lazy" attribute', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('loading="lazy"')
    })

    it('should add decoding="async" attribute', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('decoding="async"')
    })

    it('should preserve alt attribute', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('alt="test image"')
    })

    it('should preserve other attributes', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'with-attributes.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('class="responsive"')
      expect(result.code).toContain('id="main-img"')
      expect(result.code).toContain('category="hero"')
    })

    it('should handle multiple images', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'multiple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()

      // Should have 3 picture tags
      const pictureMatches = result.code.match(/<picture>/g)
      expect(pictureMatches).not.toBeNull()
      expect(pictureMatches.length).toBe(3)
    })

    it('should not transform external URLs', async () => {
      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'external.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).toBeNull()
    })
  })

  describe('Lazy Loading Configuration', () => {
    it('should use loading="eager" when lazyLoading is false', async () => {
      const plugin = imgToPicture({
        lazyLoading: false,
      })

      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('loading="eager"')
      expect(result.code).not.toContain('loading="lazy"')
    })
  })

  describe('Retina Support Configuration', () => {
    it('should not include 2x srcset when isRetinaSupport is false', async () => {
      const plugin = imgToPicture({
        isRetinaSupport: false,
      })

      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).not.toContain('2x')
      expect(result.code).not.toContain('@2x')
    })
  })

  describe('Custom Sizes Configuration', () => {
    it('should use custom sizes attribute', async () => {
      const customSizes = '(max-width: 600px) 100vw, 50vw'
      const plugin = imgToPicture({
        defaultSizes: customSizes,
      })

      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('sizes="(max-width: 600px) 100vw, 50vw"')
    })
  })

  describe('Format Configuration', () => {
    it('should only generate specified formats', async () => {
      const plugin = imgToPicture({
        formats: ['webp'],
      })

      await plugin.configResolved(mockConfig)

      const htmlFilePath = path.join(__dirname, 'fixtures', 'simple.html')
      const htmlContent = await fs.readFile(htmlFilePath, 'utf-8')

      const result = await plugin.transform(htmlContent, htmlFilePath)

      expect(result).not.toBeNull()
      expect(result.code).toContain('type="image/webp"')
      expect(result.code).not.toContain('type="image/avif"')
    })
  })
})

