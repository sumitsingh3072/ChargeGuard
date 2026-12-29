# One image for both Lambda functions. The API uses the default command; the worker's is app.aws.worker (see infra/template.yaml).
FROM public.ecr.aws/lambda/python:3.13
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /bin/uv
WORKDIR ${LAMBDA_TASK_ROOT}
COPY pyproject.toml uv.lock ./
RUN uv export --frozen --no-dev --no-emit-project -o /tmp/requirements.txt \
 && uv pip install --system --no-cache --compile-bytecode -r /tmp/requirements.txt && rm /tmp/requirements.txt
COPY app app
CMD ["app.aws.api"]
