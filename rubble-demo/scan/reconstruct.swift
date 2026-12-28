// Photos -> 3D mesh with Apple's on-device photogrammetry. Usage: reconstruct <frames folder> <output folder>
import Foundation
import RealityKit

@main struct Main {
    static func main() async {
        let a = CommandLine.arguments
        guard a.count == 3 else { print("usage: reconstruct frames out"); exit(2) }
        guard PhotogrammetrySession.isSupported else { print("ERROR This Mac can't run Apple's photogrammetry."); exit(3) }
        let out = URL(fileURLWithPath: a[2], isDirectory: true)
        var c = PhotogrammetrySession.Configuration()
        c.isObjectMaskingEnabled = false   // keep the ground, not just one object
        c.sampleOrdering = .sequential     // frames come from a video, in order
        c.featureSensitivity = .high       // concrete has little texture
        do {
            let s = try PhotogrammetrySession(input: URL(fileURLWithPath: a[1], isDirectory: true), configuration: c)
            let model = out.appendingPathComponent("model", isDirectory: true)
            try FileManager.default.createDirectory(at: model, withIntermediateDirectories: true)
            try s.process(requests: [.modelFile(url: model, detail: .reduced), .poses])
            var failed = false
            for try await o in s.outputs {
                switch o {
                case .requestProgress(let r, let f): if case .modelFile = r { print("PROGRESS \(f)") }
                case .requestComplete(_, let r):
                    if case .poses(let p) = r {
                        let rows = p.posesBySample.map { (k, v) -> [String: Any] in
                            ["file": p.urlsBySample[k]?.lastPathComponent ?? "", "t": [v.translation.x, v.translation.y, v.translation.z].map(Double.init)] }
                        try JSONSerialization.data(withJSONObject: rows).write(to: out.appendingPathComponent("poses.json"))
                    }
                case .requestError(_, let e): print("ERROR \(e)"); failed = true
                case .processingComplete: print("DONE"); exit(failed ? 1 : 0)
                case .processingCancelled: exit(1)
                default: break
                }
                fflush(stdout)
            }
        } catch { print("ERROR \(error)"); exit(1) }
    }
}
