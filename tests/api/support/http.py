HEADERS = {"X-Requested-With": "bod"}


def post(api, path, payload):
    response = api.post("/api/v1/" + path, json=payload)
    assert response.status_code == 201, response.text
    return response.json()
