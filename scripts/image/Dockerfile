FROM scratch
ARG TARGETARCH
ARG VERSION
ARG REVISION
LABEL org.opencontainers.image.source="https://github.com/moellenbeck-digital/openclaw-local-realtime-voice" \
      org.opencontainers.image.description="OpenClaw German voice installer and local Voice Lab relay" \
      org.opencontainers.image.version="$VERSION" \
      org.opencontainers.image.revision="$REVISION" \
      org.opencontainers.image.licenses="Apache-2.0 AND BSD-3-Clause"
COPY --chmod=0555 voice-${TARGETARCH} /voice
COPY --chmod=0444 LICENSE THIRD_PARTY.md go.txt go-patents.txt openclaw-voice-lab.tar.gz plugin.tgz /
USER 65532:65532
ENTRYPOINT ["/voice"]
CMD ["relay"]
