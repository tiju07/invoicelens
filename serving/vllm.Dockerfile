# Self-hosted alternative to Modal: any machine with an NVIDIA GPU.
#   docker build -f serving/vllm.Dockerfile -t invoicelens-vllm serving
#   docker run --gpus all -p 8001:8000 -v $PWD/data/models/<run>/merged-fp8:/model \
#     -e VLLM_API_KEY=... invoicelens-vllm
FROM vllm/vllm-openai:v0.33.0
ENTRYPOINT ["sh", "-c", "exec vllm serve /model --served-model-name invoicelens --host 0.0.0.0 --port 8000 --api-key \"$VLLM_API_KEY\" --max-model-len 16384 --limit-mm-per-prompt '{\"image\": 5}'"]
