#!/usr/bin/env python3
import argparse
import json
import os
import sys
from pathlib import Path

from PIL import Image


DEFAULT_MODEL_ID = "ZhengPeng7/BiRefNet"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Remove image background with a BiRefNet-compatible model.")
    parser.add_argument("--input", required=True, help="Source image path")
    parser.add_argument("--output", required=True, help="Output transparent PNG path")
    parser.add_argument("--model", default=os.environ.get("GAOTUYA_BIREFNET_MODEL", DEFAULT_MODEL_ID), help="Hugging Face model id or local model path")
    parser.add_argument("--cache-dir", default=os.environ.get("GAOTUYA_REMOVE_BACKGROUND_MODEL_CACHE_DIR", ""), help="Model download/cache directory")
    parser.add_argument("--device", default=os.environ.get("GAOTUYA_BIREFNET_DEVICE", "auto"), choices=["auto", "cpu", "mps", "cuda"], help="Torch device")
    return parser


def resolve_device(torch, requested: str):
    if requested == "cpu":
        return torch.device("cpu")
    if requested == "cuda":
        if not torch.cuda.is_available():
            raise RuntimeError("请求使用 CUDA，但当前环境不可用。")
        return torch.device("cuda")
    if requested == "mps":
        if not getattr(torch.backends, "mps", None) or not torch.backends.mps.is_available():
            raise RuntimeError("请求使用 MPS，但当前环境不可用。")
        return torch.device("mps")
    if torch.cuda.is_available():
        return torch.device("cuda")
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def ensure_parent(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)


def load_runtime():
    missing = []
    try:
        import torch
    except Exception:
        torch = None
        missing.append("torch")
    try:
        from torchvision import transforms
    except Exception:
        transforms = None
        missing.append("torchvision")
    try:
        from transformers import AutoModelForImageSegmentation
    except Exception:
        AutoModelForImageSegmentation = None
        missing.append("transformers")
    for module_name, package_name in [
        ("einops", "einops"),
        ("kornia", "kornia"),
        ("timm", "timm"),
        ("numpy", "numpy"),
        ("cv2", "opencv-python"),
        ("scipy", "scipy"),
        ("skimage", "scikit-image"),
        ("tqdm", "tqdm"),
        ("prettytable", "prettytable"),
        ("accelerate", "accelerate"),
        ("huggingface_hub", "huggingface-hub"),
    ]:
        try:
            __import__(module_name)
        except Exception:
            missing.append(package_name)

    if missing:
        raise RuntimeError(
            "BeRefNet 后端缺少 Python 依赖："
            + "、".join(missing)
            + "。请先运行“安装 BeRefNet 抠图模型.command”。"
        )
    return torch, transforms, AutoModelForImageSegmentation


def remove_background(input_path: Path, output_path: Path, model_id: str, cache_dir: str, device_name: str) -> dict:
    torch, transforms, AutoModelForImageSegmentation = load_runtime()
    device = resolve_device(torch, device_name)

    image = Image.open(input_path).convert("RGB")
    transform = transforms.Compose([
        transforms.Resize((1024, 1024)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    tensor = transform(image).unsqueeze(0)

    model_kwargs = {"trust_remote_code": True}
    normalized_cache_dir = str(cache_dir or "").strip()
    if normalized_cache_dir:
        Path(normalized_cache_dir).mkdir(parents=True, exist_ok=True)
        os.environ.setdefault("HF_HOME", normalized_cache_dir)
        os.environ.setdefault("TRANSFORMERS_CACHE", normalized_cache_dir)
        os.environ.setdefault("HUGGINGFACE_HUB_CACHE", str(Path(normalized_cache_dir) / "hub"))
        os.environ.setdefault("HF_MODULES_CACHE", str(Path(normalized_cache_dir) / "modules"))
        model_kwargs["cache_dir"] = normalized_cache_dir
    model = AutoModelForImageSegmentation.from_pretrained(model_id, **model_kwargs)
    model.to(device)
    if getattr(device, "type", "") in {"cpu", "mps"}:
        model = model.float()
    model.eval()
    model_dtype = next((parameter.dtype for parameter in model.parameters()), torch.float32)
    tensor = tensor.to(device=device, dtype=model_dtype)

    with torch.no_grad():
        output = model(tensor)
        if isinstance(output, (list, tuple)):
            mask_tensor = output[-1].sigmoid()
        elif hasattr(output, "logits"):
            mask_tensor = output.logits.sigmoid()
        else:
            mask_tensor = output.sigmoid()

    mask_tensor = mask_tensor[0]
    if mask_tensor.ndim == 3:
        mask_tensor = mask_tensor[0]
    mask = transforms.ToPILImage()(mask_tensor.float().cpu()).resize(image.size, Image.Resampling.LANCZOS)
    result = image.convert("RGBA")
    result.putalpha(mask)
    ensure_parent(output_path)
    result.save(output_path, "PNG")
    return {
        "ok": True,
        "backendId": "birefnet",
        "model": model_id,
        "cacheDir": normalized_cache_dir,
        "device": str(device),
        "width": image.width,
        "height": image.height,
    }


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    input_path = Path(args.input).expanduser().resolve()
    output_path = Path(args.output).expanduser().resolve()
    if not input_path.is_file():
        raise FileNotFoundError(f"源图片不存在：{input_path}")
    result = remove_background(input_path, output_path, args.model, args.cache_dir, args.device)
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        raise SystemExit(1)
