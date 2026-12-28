// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "ReadAloud",
    platforms: [
        .macOS(.v14),
    ],
    products: [
        .library(name: "ReadAloudCore", targets: ["ReadAloudCore"]),
        .executable(name: "ReadAloudApp", targets: ["ReadAloudApp"]),
    ],
    targets: [
        .target(
            name: "ReadAloudCore",
            linkerSettings: [
                .linkedFramework("JavaScriptCore"),
            ]
        ),
        .target(
            name: "ReadAloudAudioProbe",
            publicHeadersPath: "include",
            linkerSettings: [
                .linkedFramework("AVFoundation"),
            ]
        ),
        .testTarget(
            name: "ReadAloudCoreTests",
            dependencies: ["ReadAloudCore"]
        ),
        .testTarget(
            name: "ReadAloudAppTests",
            dependencies: ["ReadAloudApp", "ReadAloudAudioProbe"]
        ),
        .executableTarget(
            name: "ReadAloudApp",
            dependencies: ["ReadAloudCore", "ReadAloudAudioProbe"],
            linkerSettings: [
                .linkedFramework("AppKit"),
                .linkedFramework("AVFoundation"),
                .linkedFramework("ApplicationServices"),
                .linkedFramework("Carbon"),
                .linkedFramework("CoreGraphics"),
                .linkedFramework("JavaScriptCore"),
                .linkedFramework("MediaPlayer"),
            ]
        ),
    ]
)
