import logging


def configure_logging(level: str) -> None:
    # Uvicorn only configures its own loggers: without this, the app's logger.info() lines vanish
    logging.basicConfig(level=level, format="%(asctime)s %(levelname)s %(name)s: %(message)s", force=True)
