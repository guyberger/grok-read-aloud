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
        .testTarget(
            name: "ReadAloudCoreTests",
            dependencies: ["ReadAloudCore"]
        ),
        .executableTarget(
            name: "ReadAloudApp",
            dependencies: ["ReadAloudCore"],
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
