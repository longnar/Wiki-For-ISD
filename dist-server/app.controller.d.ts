export declare class AppController {
    getApiStatus(): {
        status: string;
        message: string;
        version: string;
        timestamp: string;
    };
    getApiHealth(): {
        status: string;
        mode: string;
        timestamp: string;
    };
    getHealthDb(): {
        status: string;
        database: string;
        timestamp: string;
    };
}
