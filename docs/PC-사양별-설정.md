# 내 PC에 맞게 설정하기

모든 PC가 같은 모델을 돌릴 수는 없습니다. **그래픽 메모리(VRAM)** 를 먼저 보고, 아래 표에서 내 줄을 찾으세요.

> 실제로 돌려 본 PC는 **그래픽 메모리 16GB, RAM 48GB 한 대뿐**입니다. "시험 안 함"이라고 적은 줄은 모델 크기로 어림한 권장이고, 되는지 확인하지 않았습니다.

## 1. 내 사양 보기

- 작업 관리자(Ctrl+Shift+Esc) → 성능 → GPU의 "전용 GPU 메모리", 메모리의 전체 크기.
- 또는 PowerShell에서:

```powershell
nvidia-smi --query-gpu=name,memory.total,memory.free --format=csv
```

이 명령이 없다고 나오면 NVIDIA 그래픽카드나 드라이버가 없는 것입니다. **지금 판은 NVIDIA 카드 한 장이 있어야 켜집니다.** AMD, Intel, 내장 그래픽, NVIDIA 두 장은 켜지지 않습니다.

## 2. 내 줄 찾기

| 그래픽 메모리 | 쓸 모델 | 켜는 방법 | 확인 |
|---|---|---|---|
| **16GB 이상** | Muse Glimmer 1.5 30B | `Start-OpenSky.ps1 -Basalt` 또는 붙이는 말 없이 | 16GB에서 씀. 24GB 이상은 시험 안 함 |
| **12GB 이상 16GB 미만** | Qwen 9B급 (`qwen3.5:9b`, 약 6.6GB) | `Start-OpenSky.ps1 -Nearby` | 시험 안 함 |
| **8GB 이상 12GB 미만** | Qwen 4B급 (`qwen3.5:4b`, 약 3.4GB) | `Start-OpenSky.ps1 -Nearby` | 시험 안 함 |
| **8GB 미만** | Qwen 2B급 (`qwen3-vl:2b`, 약 1.9GB) 또는 인터넷 서버 | `-Nearby` 또는 `-Remote` | 시험 안 함. 복잡한 일은 기대하기 어려움 |

- 30B 모델은 켤 때 그래픽 메모리가 **13,400MiB 넘게 비어 있어야** 합니다. 12GB 카드에서는 켜지지 않습니다.
- 16GB라도 게임, 영상 편집, 다른 AI가 메모리를 쓰고 있으면 켜지지 않습니다. 먼저 닫거나 `-Clear`를 붙이세요. `-Clear`는 다른 프로그램의 창을 닫으니 저장부터 하세요. 무엇이 닫힐지는 `Free-Graphics.ps1 -List`로 볼 수 있습니다.
- 모델은 **그림을 볼 수 있는 것**이어야 합니다. 글만 아는 모델로는 화면을 못 봅니다.
- **작은 모델일수록 잘못 누르거나 중간에 헤매는 일이 많습니다.** 규칙과 지시문은 30B에 맞춰 다듬었습니다.

### RAM

| RAM | 권장 |
|---|---|
| 48GB | 시험한 구성 |
| 32GB | 켤 때 `-Basalt`는 7GB, 기본 엔진은 13.5GB가 비어 있어야 합니다. 시험 안 함 |
| 16GB | `-Nearby`나 `-Remote`. 켤 때 5.5GB가 비어 있어야 합니다. 시험 안 함 |
| 8GB | 권하지 않습니다 |

### 음성 인식

한국어 음성 인식도 그래픽 메모리를 약 1.25GB 씁니다. 자리가 모자라면 저절로 프로세서에서 도는 작은 모델로 바뀝니다. 따로 고칠 것은 없지만, 이때는 말을 더 자주 잘못 알아듣습니다.

## 3. 16GB 이상: 30B 모델

이 저장소에는 모델과 엔진이 없습니다. 게다가 개발 때 쓴 두 엔진은 **소스를 고쳐 직접 빌드한 것**이라, 공식 엔진 파일을 넣으면 확인값이 달라 시작하지 않습니다. 자세한 것은 [README](../README.md#실행에-필요한-것)에 있습니다.

그 엔진이 없으면 16GB에서도 아래 `-Nearby`를 쓰는 편이 현실적입니다. Ollama 같은 서버가 돌릴 수 있는 더 큰 그림 모델을 고르면 됩니다.

## 4. 12GB 미만, 또는 엔진이 없을 때: Qwen으로 바꾸기

`-Nearby`는 이 PC에서 도는 다른 모델 서버에 붙습니다. OpenAI 방식의 채팅 API를 여는 서버면 됩니다(Ollama, LM Studio, llama.cpp의 `llama-server`). 이 PC 안의 주소만 받으므로 화면이 밖으로 나가지 않습니다.

아래는 Ollama의 보기입니다.

1. [Ollama](https://ollama.com)를 설치하고 모델을 받습니다. 이름과 크기는 [ollama.com/library](https://ollama.com/library)에서 다시 확인하세요.

```powershell
ollama pull qwen3.5:4b
```

2. 한 번에 읽는 길이를 8192로 맞춥니다. **꼭 필요합니다.** 짧으면 지시문이 잘려 엉뚱하게 움직입니다. 넣은 뒤 Ollama를 완전히 껐다 켜세요.

```powershell
[Environment]::SetEnvironmentVariable('OLLAMA_CONTEXT_LENGTH','8192','User')
```

3. `local.example.json`을 `local.json`으로 복사하고 두 줄을 고칩니다. 나머지 `bxd`와 `basalt` 줄은 지워도 됩니다.

```json
{
  "node": "C:\\Program Files\\nodejs\\node.exe",
  "server": "http://127.0.0.1:11434/v1",
  "serverModel": "qwen3.5:4b"
}
```

LM Studio의 주소는 보통 `http://127.0.0.1:1234/v1`, `llama-server`는 `http://127.0.0.1:8080/v1`입니다. 모델 이름은 그 서버가 보여 주는 이름 그대로 적습니다.

4. 모델이 그림을 보는지 확인합니다. `"ok":true,"sees":true`가 나와야 합니다.

```powershell
node core\nearby.cjs --check
```

5. 켭니다.

```powershell
pwsh -File .\Start-OpenSky.ps1 -Nearby
```

## 5. 안 될 때

| 보이는 것 | 할 일 |
|---|---|
| "메모리나 온도 조건을 만족하지 못했습니다" | 그래픽 메모리나 RAM을 쓰는 프로그램을 닫고 다시 켜기. 그래도 같으면 표에서 한 줄 아래 모델로 |
| "다른 모델 서버가 정해져 있지 않습니다" | `local.json`의 `server`와 `serverModel` 확인 |
| 확인에서 `service_offline` | 모델 서버가 켜져 있는지, 주소의 숫자가 맞는지 확인 |
| 확인에서 `service_model` | 모델 이름이 틀렸거나 받지 않은 모델 |
| 확인에서 `"sees":false` | 그림을 못 보는 모델. 다른 모델로 |
| "적힌 글이 너무 많아" | 서버의 읽는 길이가 8192보다 짧지 않은지 확인 |
| 너무 느림 | 더 작은 모델로. 모델이 그래픽 메모리를 넘치면 프로세서에서 돌아 크게 느려집니다(`ollama ps`에서 GPU 100%인지 확인) |
