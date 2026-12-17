from bod_module_kit import Plugin, load_plugin


def plugin() -> Plugin:
    return load_plugin(__name__, "bod-timetable", __file__)
