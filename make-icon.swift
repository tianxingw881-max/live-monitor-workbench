import AppKit
import Foundation

let size = 1024
let image = NSImage(size: NSSize(width: size, height: size))
image.lockFocus()
let background = NSBezierPath(roundedRect: NSRect(x: 45, y: 45, width: 934, height: 934), xRadius: 220, yRadius: 220)
NSColor(calibratedRed: 0.05, green: 0.05, blue: 0.05, alpha: 1).setFill()
background.fill()

NSColor(calibratedRed: 1, green: 0.82, blue: 0, alpha: 1).setFill()
NSBezierPath(roundedRect: NSRect(x: 175, y: 215, width: 560, height: 594), xRadius: 96, yRadius: 96).fill()
NSBezierPath(roundedRect: NSRect(x: 743, y: 374, width: 112, height: 280), xRadius: 36, yRadius: 36).fill()

NSColor(calibratedRed: 0.05, green: 0.05, blue: 0.05, alpha: 1).setFill()
NSBezierPath(roundedRect: NSRect(x: 260, y: 298, width: 390, height: 430), xRadius: 48, yRadius: 48).fill()
NSColor(calibratedRed: 0.97, green: 0.31, blue: 0.27, alpha: 1).setFill()
NSBezierPath(ovalIn: NSRect(x: 369, y: 398, width: 170, height: 170)).fill()
image.unlockFocus()

let tiff = image.tiffRepresentation!
let bitmap = NSBitmapImageRep(data: tiff)!
let png = bitmap.representation(using: .png, properties: [:])!
try png.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
