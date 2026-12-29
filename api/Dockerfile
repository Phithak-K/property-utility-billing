# Stage 1: Build Go binary
FROM golang:1.23-alpine AS builder

WORKDIR /src

RUN apk add --no-cache ca-certificates tzdata

COPY go.mod go.sum* ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/dorm-billing-api ./cmd/server

# Stage 2: Minimal non-root runtime
FROM alpine:3.21

RUN apk add --no-cache ca-certificates tzdata \
    && addgroup -g 10001 -S appgroup \
    && adduser -u 10001 -S appuser -G appgroup

WORKDIR /app
COPY --from=builder /out/dorm-billing-api /app/dorm-billing-api

RUN chown -R appuser:appgroup /app

USER appuser:appgroup

EXPOSE 8080
ENV PORT=8080

ENTRYPOINT ["/app/dorm-billing-api"]
