class FakeRedis:
    def __init__(self) -> None:
        self.values: dict[str, str] = {}

    def ping(self) -> bool:
        return True

    def get(self, key: str) -> str | None:
        return self.values.get(key)

    def pipeline(self, *, transaction: bool = True):
        assert transaction
        return FakePipeline(self)

    def incr(self, key: str) -> int:
        value = int(self.values.get(key, "0")) + 1
        self.values[key] = str(value)
        return value

    def expire(self, key: str, seconds: int) -> bool:
        return True

    def getdel(self, key: str) -> str | None:
        return self.values.pop(key, None)

    def set(self, key: str, value: str, ex: int, nx: bool = False) -> bool:
        if nx and key in self.values:
            return False
        self.values[key] = value
        return True

    def delete(self, *keys: str) -> int:
        deleted_keys = 0

        for key in keys:
            if key in self.values:
                del self.values[key]
                deleted_keys += 1

        return deleted_keys


class FakePipeline:
    def __init__(self, redis: FakeRedis):
        self.redis = redis
        self.commands = []

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass

    def incr(self, key):
        self.commands.append((self.redis.incr, (key,)))

    def expire(self, key, seconds, *, nx=False):
        self.commands.append((self.redis.expire, (key, seconds)))

    def execute(self):
        return [command(*args) for command, args in self.commands]
