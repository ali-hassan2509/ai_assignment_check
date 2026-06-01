# AI Assignment Checker

Production-ready SaaS starter for automated assignment evaluation using Django, DRF, React, Celery, OCR, LangChain, Pinecone, and OpenAI/Gemini.

## Quick start

1. Copy environment file:
   ```bash
   cp .env.example .env
   ```
2. Start services:
   ```bash
   docker compose up --build
   ```
3. Open:
   - Frontend: http://localhost:3000
   - Backend API: http://localhost:8000/api/v1/
   - Swagger: http://localhost:8000/api/docs/

## Current delivery phase

This repository contains:
- Django project setup with app separation
- Custom user model and RBAC foundation
- School, assignment, submission, billing, analytics, notification models
- JWT auth and Swagger configuration
- Celery task scaffolding for OCR and AI evaluation
- React + Vite + Tailwind dashboard shell
- Dockerized local development environment

Additional hardening, test expansion, and deeper AI orchestration can be added incrementally.
