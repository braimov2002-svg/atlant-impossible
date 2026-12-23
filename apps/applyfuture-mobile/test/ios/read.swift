// Reads the words of a picture and where they stand, in parts of its width and height, for test/phone.mjs. Runs on the Mac.
//   swiftc -O read.swift -o read && ./read screen.png
import Foundation
import Vision

let picture = URL(fileURLWithPath: CommandLine.arguments[1])

func read(_ level: VNRequestTextRecognitionLevel) throws -> [[String: Any]] {
    let ask = VNRecognizeTextRequest()
    ask.recognitionLevel = level
    ask.recognitionLanguages = ["en-US"]
    ask.usesLanguageCorrection = false
    try VNImageRequestHandler(url: picture).perform([ask])
    return (ask.results ?? []).compactMap { line in
        guard let best = line.topCandidates(1).first else { return nil }
        return ["name": best.string, "x": Double(line.boundingBox.midX), "y": Double(1 - line.boundingBox.midY)]
    }
}

// Reading well wants more of the machine than some have.
let words = try (try? read(.accurate)) ?? read(.fast)
print(String(decoding: try JSONSerialization.data(withJSONObject: words), as: UTF8.self))
