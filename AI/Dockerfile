FROM python:3.12-alpine
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HOST=0.0.0.0 PORT=8000
COPY scoring.py server.py water_estimator.py model.json ./
USER 65534:65534
EXPOSE 8000
CMD ["python", "server.py"]
