pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "barCount"

// 0단계: C50i 수음 품질 검증용 앱. 본 앱 모듈(app)은 이후 단계에서 추가한다.
include(":mictest")
