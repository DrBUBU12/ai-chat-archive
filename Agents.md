rules:
- use `uv` (environment `./.venv`) if you need python, and also use mirror https://mirrors.tuna.tsinghua.edu.cn/help/pypi/ for uv or pip downloads.
- prefer modelscope, or use mirror for downloading huggingface models and data. `HF_ENDPOINT=https://hf-mirror.com python your_script.py`, and you may also need to set environment variables in your Python code. Prefer `HF_HUB_DISABLE_XET=1` together with the mirror.
- always keep the history.md file updated with essential information after important changes, using timestamp YYYY-MM-DD:hh-mm-ss.
